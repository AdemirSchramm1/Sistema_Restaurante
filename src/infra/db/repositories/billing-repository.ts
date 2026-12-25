import { and, asc, desc, eq, gte, isNull, lte, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type {
  BillingSettingsRepo,
  ClosedTabRow,
  CourtesyRecord,
  OpenTabRow,
  TabFilter,
  TabPaymentRecord,
  TabRecord,
  TabRepo,
} from "@/application/billing/ports";
import { d } from "@/domain/shared/decimal";
import { err, ok } from "@/domain/shared/result";
import type { DiscountKind } from "@/domain/billing/discount";
import type { Tx } from "../db";
import {
  diningTables,
  orderLines,
  orders,
  recipes,
  restaurants,
  tabCards,
  tabCourtesies,
  tabEvents,
  tabPaymentRemovals,
  tabPayments,
  tableTabs,
  users,
} from "../schema";
import { dec, isUniqueViolation, str, withSavepoint } from "./util";

const closer = alias(users, "closer");
const payer = alias(users, "payer");
const remover = alias(users, "remover");
const giver = alias(users, "giver");

export function tabRepository(tx: Tx, restaurantId: string, ids: () => string): TabRepo {
  const tabSelect = () =>
    tx
      .select({
        t: tableTabs,
        tableName: diningTables.name,
        cardNumber: tabCards.number,
        closedByName: closer.name,
      })
      .from(tableTabs)
      // A conta é da mesa ou da comanda (spec 021).
      .leftJoin(diningTables, eq(diningTables.id, tableTabs.tableId))
      .leftJoin(tabCards, eq(tabCards.id, tableTabs.cardId))
      .leftJoin(closer, eq(closer.id, tableTabs.closedBy));
  type TabRow = Awaited<ReturnType<ReturnType<typeof tabSelect>["execute"]>>[number];
  const toTab = ({ t, tableName, cardNumber, closedByName }: TabRow): TabRecord => ({
    id: t.id,
    tableId: t.tableId,
    tableName,
    cardId: t.cardId,
    cardNumber,
    status: t.status,
    openedAt: t.openedAt,
    serviceRate: dec(t.serviceRate),
    serviceWaived: t.serviceWaived,
    discount:
      t.discountKind && t.discountValue && t.discountReason
        ? { kind: t.discountKind, value: d(t.discountValue), reason: t.discountReason }
        : null,
    closedAt: t.closedAt,
    closedByName,
    closedDay: t.closedDay,
    closedTotals:
      t.subtotal && t.serviceCharge && t.total
        ? {
            subtotal: d(t.subtotal),
            courtesy: d(t.courtesy),
            discount: d(t.discount),
            serviceCharge: d(t.serviceCharge),
            total: d(t.total),
          }
        : null,
    version: t.version,
  });

  const paymentSelect = () =>
    tx
      .select({
        p: tabPayments,
        byName: payer.name,
        removedAt: tabPaymentRemovals.createdAt,
        removedByName: remover.name,
      })
      .from(tabPayments)
      .leftJoin(payer, eq(payer.id, tabPayments.createdBy))
      .leftJoin(tabPaymentRemovals, eq(tabPaymentRemovals.paymentId, tabPayments.id))
      .leftJoin(remover, eq(remover.id, tabPaymentRemovals.createdBy));
  type PaymentRow = Awaited<ReturnType<ReturnType<typeof paymentSelect>["execute"]>>[number];
  const toPayment = ({ p, byName, removedAt, removedByName }: PaymentRow): TabPaymentRecord => ({
    id: p.id,
    method: p.method,
    amount: d(p.amount),
    received: dec(p.received),
    change: dec(p.change),
    at: p.createdAt,
    byName,
    removedAt,
    removedByName,
  });

  const bump = (id: string, at: Date, by: string | null, set: Partial<typeof tableTabs.$inferInsert> = {}) =>
    tx
      .update(tableTabs)
      .set({ ...set, version: sql`${tableTabs.version} + 1`, updatedAt: at, updatedBy: by })
      .where(eq(tableTabs.id, id));

  const notRemoved = sql`not exists (select 1 from ${tabPaymentRemovals} r where r.payment_id = ${tabPayments.id})`;
  const closedIn = (f: TabFilter) =>
    and(
      eq(tableTabs.status, "CLOSED"),
      gte(tableTabs.closedDay, f.fromDay),
      lte(tableTabs.closedDay, f.toDay),
      f.tableId ? eq(tableTabs.tableId, f.tableId) : undefined,
      // Índice table_tabs_card (spec 021).
      f.cardNumber
        ? sql`${tableTabs.cardId} = (select c.id from ${tabCards} c where c.restaurant_id = ${restaurantId}
                and c.number = ${f.cardNumber})`
        : undefined,
    );

  /**
   * Contas abertas com os pedidos (situação e total) e os pagamentos de cada uma numa consulta
   * (spec 020): o Caixa, o Lançar pedido e a mesa do Lançar pedido. Antes eram 3 idas em série.
   * `closed_at is null` repete `status = 'OPEN'` (`table_tabs_closed`) só para o planejador: com o RLS
   * ele ignora a estatística do enum e acha que metade das contas do histórico está aberta; a do
   * `is null` ele usa. Sem isso, a mesa do Lançar pedido lia todos os pedidos da mesa
   * (`indexes-volume.test.ts`).
   */
  async function readOpenTabs(where: SQL, order: SQL): Promise<OpenTabRow[]> {
    // A conta é da mesa ou da comanda; cada pedido diz a mesa onde foi feito (spec 021).
    const r = await tx.execute(sql`
      select t.id, t.table_id, d.name as table_name, t.card_id, c.number as card_number,
             t.opened_at, t.service_rate, t.service_waived, t.version, t.discount_kind, t.discount_value,
             -- Cortesias ativas de pedidos não cancelados (spec 024).
             coalesce((select sum(l.unit_price * tc.quantity)
                         from ${tabCourtesies} tc
                         join ${orderLines} l on l.id = tc.order_line_id
                         join ${orders} co on co.id = l.order_id
                        where tc.tab_id = t.id and tc.removed_at is null and co.status <> 'CANCELLED'), 0)::text
               as courtesy,
             coalesce((select json_agg(json_build_object('status', o.status, 'total', o.total::text,
                                                         'tableId', o.table_id, 'tableName', od.name)
                                       order by o.submitted_at, o.number)
                         from ${orders} o left join ${diningTables} od on od.id = o.table_id
                        where o.tab_id = t.id), '[]') as orders,
             coalesce((select json_agg(json_build_object(
                                'amount', p.amount::text,
                                'removed', exists (select 1 from ${tabPaymentRemovals} r where r.payment_id = p.id)))
                         from ${tabPayments} p where p.tab_id = t.id), '[]') as payments
        from ${tableTabs} t
        left join ${diningTables} d on d.id = t.table_id
        left join ${tabCards} c on c.id = t.card_id
       where t.restaurant_id = ${restaurantId} and t.status = 'OPEN' and t.closed_at is null and ${where}
       ${order}`);
    return (
      r.rows as {
        id: string;
        table_id: string | null;
        table_name: string | null;
        card_id: string | null;
        card_number: number | null;
        opened_at: string | Date;
        service_rate: string | null;
        service_waived: boolean;
        version: number;
        discount_kind: DiscountKind | null;
        discount_value: string | null;
        courtesy: string;
        orders: {
          status: OpenTabRow["orders"][number]["status"];
          total: string;
          tableId: string | null;
          tableName: string | null;
        }[];
        payments: { amount: string; removed: boolean }[];
      }[]
    ).map((row) => ({
      id: row.id,
      tableId: row.table_id,
      tableName: row.table_name,
      cardId: row.card_id,
      cardNumber: row.card_number,
      openedAt: new Date(row.opened_at),
      serviceRate: dec(row.service_rate),
      serviceWaived: row.service_waived,
      version: row.version,
      orders: row.orders.map((o) => ({
        status: o.status,
        total: d(o.total),
        tableId: o.tableId,
        tableName: o.tableName,
      })),
      payments: row.payments.map((p) => ({ amount: d(p.amount), removed: p.removed })),
      courtesy: d(row.courtesy),
      discount:
        row.discount_kind && row.discount_value
          ? { kind: row.discount_kind, value: d(row.discount_value) }
          : null,
    }));
  }

  return {
    async openForOrder(tableId, at, serviceRate) {
      // Um comando só: abre a conta ou, se a mesa já tem uma aberta, trava e soma 1 na versão dela.
      // Assim nenhum fechamento entra entre achar a conta e mexer nela.
      const id = ids();
      const [row] = await tx
        .insert(tableTabs)
        .values({
          id,
          restaurantId,
          createdAt: at,
          updatedAt: at,
          tableId,
          status: "OPEN",
          openedAt: at,
          serviceRate: str(serviceRate),
        })
        .onConflictDoUpdate({
          target: [tableTabs.restaurantId, tableTabs.tableId],
          targetWhere: sql`status = 'OPEN'`,
          set: { version: sql`${tableTabs.version} + 1`, updatedAt: at, updatedBy: null },
        })
        .returning({ id: tableTabs.id });
      return { id: row!.id, opened: row!.id === id };
    },

    async openForCardOrder(cardId, at, serviceRate) {
      // Como a da mesa: dois primeiros pedidos ao mesmo tempo abrem uma conta só (spec 021, R5).
      const id = ids();
      const [row] = await tx
        .insert(tableTabs)
        .values({
          id,
          restaurantId,
          createdAt: at,
          updatedAt: at,
          cardId,
          status: "OPEN",
          openedAt: at,
          serviceRate: str(serviceRate),
        })
        .onConflictDoUpdate({
          target: [tableTabs.restaurantId, tableTabs.cardId],
          targetWhere: sql`status = 'OPEN' and card_id is not null`,
          set: { version: sql`${tableTabs.version} + 1`, updatedAt: at, updatedBy: null },
        })
        .returning({ id: tableTabs.id });
      return { id: row!.id, opened: row!.id === id };
    },

    async get(id) {
      const [r] = await tabSelect().where(eq(tableTabs.id, id));
      return r ? toTab(r) : null;
    },

    async lock(id) {
      const [r] = await tabSelect().where(eq(tableTabs.id, id)).for("update", { of: tableTabs });
      return r ? toTab(r) : null;
    },

    async touch(id, audit) {
      await bump(id, audit.at, audit.by);
    },

    listOpen: () => readOpenTabs(sql`true`, sql`order by t.opened_at, t.id`),

    async openForTable(tableId) {
      const [tab] = await readOpenTabs(sql`t.table_id = ${tableId}`, sql``);
      return tab ?? null;
    },

    openAtTable: (tableId) =>
      readOpenTabs(
        sql`(t.table_id = ${tableId} or (t.card_id is not null and exists (select 1 from ${orders} o
              where o.tab_id = t.id and o.table_id = ${tableId} and o.status <> 'CANCELLED')))`,
        sql`order by c.number`,
      ),

    async payments(tabId) {
      const rows = await paymentSelect()
        .where(eq(tabPayments.tabId, tabId))
        .orderBy(asc(tabPayments.createdAt), asc(tabPayments.id));
      return rows.map(toPayment);
    },

    async events(tabId) {
      const rows = await tx
        .select({
          kind: tabEvents.kind,
          reason: tabEvents.reason,
          details: tabEvents.details,
          userName: users.name,
          at: tabEvents.at,
        })
        .from(tabEvents)
        .leftJoin(users, eq(users.id, tabEvents.userId))
        .where(eq(tabEvents.tabId, tabId))
        .orderBy(asc(tabEvents.at), asc(tabEvents.id));
      return rows.map((r) => ({ ...r, details: (r.details as Record<string, unknown> | null) ?? null }));
    },

    async paymentByClientRequest(tabId, clientRequestId) {
      const [r] = await paymentSelect().where(
        and(eq(tabPayments.tabId, tabId), eq(tabPayments.clientRequestId, clientRequestId)),
      );
      return r ? toPayment(r) : null;
    },

    async getPayment(tabId, paymentId) {
      const [r] = await paymentSelect().where(
        and(eq(tabPayments.tabId, tabId), eq(tabPayments.id, paymentId)),
      );
      return r ? toPayment(r) : null;
    },

    async insertPayment(p, audit) {
      await tx.insert(tabPayments).values({
        id: p.id,
        restaurantId,
        createdAt: audit.at,
        createdBy: audit.by,
        tabId: p.tabId,
        method: p.method,
        amount: p.amount.toFixed(2),
        received: p.received?.toFixed(2) ?? null,
        change: p.change?.toFixed(2) ?? null,
        clientRequestId: p.clientRequestId,
        cashSessionId: p.cashSessionId,
      });
    },

    async removePayment(paymentId, id, cashSessionId, audit) {
      // A conta está travada e o caso de uso já viu que o pagamento não foi tirado; o índice
      // único tab_payment_removals_payment continua de guarda.
      await tx.insert(tabPaymentRemovals).values({
        id,
        restaurantId,
        createdAt: audit.at,
        createdBy: audit.by,
        paymentId,
        cashSessionId,
      });
    },

    async addEvent(e) {
      await tx.insert(tabEvents).values({
        id: e.id,
        restaurantId,
        createdAt: e.at,
        createdBy: e.userId,
        tabId: e.tabId,
        kind: e.kind,
        reason: e.reason ?? null,
        details: e.details ?? null,
        userId: e.userId,
        at: e.at,
      });
    },

    async setServiceWaived(id, waived, audit) {
      await bump(id, audit.at, audit.by, { serviceWaived: waived });
    },

    async courtesies(tabId) {
      const rows = await tx
        .select({
          c: tabCourtesies,
          orderId: orderLines.orderId,
          line: orderLines.position,
          unitPrice: orderLines.unitPrice,
          byName: giver.name,
        })
        .from(tabCourtesies)
        .innerJoin(orderLines, eq(orderLines.id, tabCourtesies.orderLineId))
        .innerJoin(orders, eq(orders.id, orderLines.orderId))
        .leftJoin(giver, eq(giver.id, tabCourtesies.createdBy))
        .where(and(eq(tabCourtesies.tabId, tabId), isNull(tabCourtesies.removedAt)))
        .orderBy(asc(orders.submittedAt), asc(orders.number), asc(orderLines.position));
      return rows.map((r): CourtesyRecord => ({
        id: r.c.id,
        orderId: r.orderId,
        line: r.line,
        quantity: r.c.quantity,
        amount: d(r.unitPrice).times(r.c.quantity),
        reason: r.c.reason,
        byName: r.byName,
        at: r.c.createdAt,
      }));
    },

    async courtesyLine(tabId, orderId, line) {
      const [r] = await tx
        .select({
          id: orderLines.id,
          quantity: orderLines.quantity,
          unitPrice: orderLines.unitPrice,
          productName: recipes.name,
          orderStatus: orders.status,
        })
        .from(orderLines)
        .innerJoin(orders, eq(orders.id, orderLines.orderId))
        .innerJoin(recipes, eq(recipes.id, orderLines.recipeId))
        .where(and(eq(orders.id, orderId), eq(orders.tabId, tabId), eq(orderLines.position, line)));
      return r ? { ...r, unitPrice: d(r.unitPrice) } : null;
    },

    async insertCourtesy(c, audit) {
      await tx.insert(tabCourtesies).values({
        id: c.id,
        restaurantId,
        createdAt: audit.at,
        createdBy: audit.by,
        tabId: c.tabId,
        orderLineId: c.orderLineId,
        quantity: c.quantity,
        reason: c.reason,
      });
    },

    async removeCourtesy(tabId, id, audit) {
      const r = await tx
        .update(tabCourtesies)
        .set({ removedAt: audit.at, removedBy: audit.by })
        .where(and(eq(tabCourtesies.id, id), eq(tabCourtesies.tabId, tabId), isNull(tabCourtesies.removedAt)))
        .returning({ id: tabCourtesies.id });
      return r.length > 0;
    },

    async setDiscount(id, discount, audit) {
      await bump(id, audit.at, audit.by, {
        discountKind: discount?.kind ?? null,
        discountValue: discount?.value.toFixed(2) ?? null,
        discountReason: discount?.reason ?? null,
      });
    },

    async close(id, s, audit) {
      await bump(id, audit.at, audit.by, {
        status: "CLOSED",
        closedAt: audit.at,
        closedBy: audit.by,
        closedDay: s.closedDay,
        courtesy: s.courtesy.toFixed(2),
        discount: s.discount.toFixed(2),
        subtotal: s.subtotal.toFixed(2),
        serviceCharge: s.serviceCharge.toFixed(2),
        total: s.total.toFixed(2),
        cashSessionId: s.cashSessionId,
      });
    },

    async countOpen() {
      const [r] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(tableTabs)
        .where(and(eq(tableTabs.restaurantId, restaurantId), eq(tableTabs.status, "OPEN")));
      return r!.n;
    },

    async countOpenByOwner() {
      const [r] = await tx
        .select({
          tables: sql<number>`(count(*) - count(${tableTabs.cardId}))::int`,
          cards: sql<number>`count(${tableTabs.cardId})::int`,
        })
        .from(tableTabs)
        .where(and(eq(tableTabs.restaurantId, restaurantId), eq(tableTabs.status, "OPEN")));
      return r!;
    },

    async reopen(id, audit) {
      try {
        await withSavepoint(tx, () =>
          bump(id, audit.at, audit.by, {
            status: "OPEN",
            closedAt: null,
            closedBy: null,
            closedDay: null,
            subtotal: null,
            serviceCharge: null,
            total: null,
            courtesy: "0",
            discount: "0",
          }),
        );
        return ok(undefined);
      } catch (e) {
        if (isUniqueViolation(e, "table_tabs_one_open")) return err("TABLE_HAS_OPEN_TAB");
        if (isUniqueViolation(e, "table_tabs_one_open_card")) return err("CARD_HAS_OPEN_TAB");
        throw e;
      }
    },

    async listClosed(f) {
      const rows = await tabSelect().where(closedIn(f)).orderBy(desc(tableTabs.closedAt), desc(tableTabs.id));
      return rows.map((r): ClosedTabRow => {
        const t = toTab(r);
        return {
          id: t.id,
          tableId: t.tableId,
          tableName: t.tableName,
          cardId: t.cardId,
          cardNumber: t.cardNumber,
          openedAt: t.openedAt,
          closedAt: t.closedAt!,
          closedDay: t.closedDay!,
          closedByName: t.closedByName,
          ...t.closedTotals!,
        };
      });
    },

    async paidByMethod(f) {
      const rows = await tx
        .select({ method: tabPayments.method, amount: sql<string>`sum(${tabPayments.amount})` })
        .from(tabPayments)
        .innerJoin(tableTabs, eq(tableTabs.id, tabPayments.tabId))
        .where(and(closedIn(f), notRemoved))
        .groupBy(tabPayments.method);
      return rows.map((r) => ({ method: r.method, amount: d(r.amount) }));
    },
  };
}

export function billingSettingsRepository(tx: Tx, restaurantId: string): BillingSettingsRepo {
  return {
    async get() {
      const [r] = await tx
        .select({
          rate: restaurants.serviceChargeRate,
          limit: restaurants.cashierDiscountLimit,
          version: restaurants.version,
        })
        .from(restaurants)
        .where(eq(restaurants.id, restaurantId));
      if (!r) throw new Error("restaurante não encontrado");
      return { serviceChargeRate: dec(r.rate), cashierDiscountLimit: d(r.limit), version: r.version };
    },
    async forOrder() {
      const [r] = await tx
        .select({ rate: restaurants.serviceChargeRate, tabMode: restaurants.tabMode })
        .from(restaurants)
        .where(eq(restaurants.id, restaurantId))
        .for("key share");
      if (!r) throw new Error("restaurante não encontrado");
      return { serviceChargeRate: dec(r.rate), tabMode: r.tabMode };
    },
    async setServiceChargeRate(rate, version, audit) {
      const r = await tx
        .update(restaurants)
        .set({ serviceChargeRate: str(rate), version: version + 1, updatedAt: audit.at, updatedBy: audit.by })
        .where(and(eq(restaurants.id, restaurantId), eq(restaurants.version, version)))
        .returning({ id: restaurants.id });
      return r.length ? ok(undefined) : err("STALE_RECORD");
    },
    async setCashierDiscountLimit(limit, version, audit) {
      const r = await tx
        .update(restaurants)
        .set({
          cashierDiscountLimit: limit.toFixed(2),
          version: version + 1,
          updatedAt: audit.at,
          updatedBy: audit.by,
        })
        .where(and(eq(restaurants.id, restaurantId), eq(restaurants.version, version)))
        .returning({ id: restaurants.id });
      return r.length ? ok(undefined) : err("STALE_RECORD");
    },
  };
}

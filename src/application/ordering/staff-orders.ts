import type { Deps, Repos } from "../ports";
import type { RequestContext } from "../context";
import { authorize } from "../shared";
import { activePayments } from "../billing/tabs";
import type { OpenTabRow } from "../billing/ports";
import type { MenuProduct } from "./menu";
import type { OrderRecord, TabCardRow } from "./ports";
import { saveOrder } from "./save-order";
import { parseCardInput, parseStaffOrderInput } from "./staff-order-input";
import { usableCard } from "./tab-cards";
import { can } from "@/domain/access/permissions";
import { tabTotals } from "@/domain/billing/tab";
import { buildStaffMenu, staffProduct } from "@/domain/menu/staff-menu";
import type { CustomerMenu } from "@/domain/menu/customer-menu";
import { menuProducts } from "@/domain/menu/customer-menu";
import { businessDay } from "@/domain/ordering/business-day";
import { checkOrder } from "@/domain/ordering/checkout";
import { checkKitchenNote } from "@/domain/ordering/kitchen-note";
import { cancelScope, type OrderSource, type OrderStatus } from "@/domain/ordering/order";
import { sameRequest, type StaffRequest } from "@/domain/ordering/staff-request";
import { cardLabel } from "@/domain/ordering/tab-card";
import type { ComponentRef } from "@/domain/inventory/recipe";
import { d, type Decimal } from "@/domain/shared/decimal";
import { err, ok, type Result } from "@/domain/shared/result";

/** Garçom lança o pedido da mesa (spec 015, contracts/use-cases.md). */

const ENTITY = "order";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type StaffTableView = {
  id: string;
  name: string;
  tab: { id: string; openedAt: string; total: string } | null;
  /**
   * Só no modo Comanda (spec 021, US3-6): quantas comandas abertas pediram nesta mesa e a soma dos
   * pedidos não cancelados feitos aqui; nulo quando nenhuma pediu.
   */
  cards?: { count: number; amount: string } | null;
  readyCount: number;
};

/** Comanda aberta que pediu na mesa: "Comanda 045 · R$ 64,90", com o total de agora da conta dela. */
export type StaffCardView = { number: number; label: string; tabId: string; total: string };

export type StaffMenuProduct = MenuProduct & { soldOut: boolean };

export type StaffMenuView = {
  table: { id: string; name: string };
  tab: { id: string; total: string } | null;
  /** Só no modo Comanda (spec 021): as comandas abertas que pediram nesta mesa, para o envio. */
  cards?: StaffCardView[];
  /** Modo Comanda sem nenhuma comanda (validação B1.6): o envio diz o motivo em vez de pedir a leitura. */
  noCards?: true;
  qrOrdersOff: boolean;
} & CustomerMenu<StaffMenuProduct>;

export type PlaceStaffOrderResult = {
  orderId: string;
  number: number;
  total: string;
  tableName: string;
  /** Só no modo Comanda (spec 021): "Comanda 045". */
  cardLabel?: string;
  previousTabClosed: boolean;
};

/** A comanda lida no envio do garçom (spec 021, US3-2) e a conta aberta dela agora, se houver. */
export type CardPeek = { number: number; label: string; tabId: string | null };

/** Escolhas de uma linha gravada, para Pedir de novo e o aviso de pedido parecido (R20, R21). */
export type AgainLine = {
  recipeId: string;
  quantity: number;
  addons: { addonId: string; times: number }[];
  removals: ComponentRef[];
  kitchenNote: string | null;
};

export type TableOrderView = {
  id: string;
  number: number;
  /** Só no modo Comanda (spec 021): "Comanda 045". */
  cardLabel?: string;
  submittedAt: string;
  source: OrderSource;
  placedById: string | null;
  placedByName: string | null;
  status: OrderStatus;
  total: string;
  version: number;
  canCancel: boolean;
  canDeliver: boolean;
  lines: {
    quantity: number;
    productName: string;
    changes: string[];
    kitchenNote: string | null;
    again: AgainLine;
  }[];
};

export type TableOrdersView = {
  table: { id: string; name: string };
  tab: {
    id: string;
    subtotal: string;
    serviceCharge: string;
    total: string;
    paid: string;
    remaining: string;
  } | null;
  /** Só no modo Comanda (spec 021): a conta de cada comanda que pediu nesta mesa (Ver conta). */
  cards?: StaffCardView[];
  orders: TableOrderView[];
};

/** Conta aberta de cada mesa, com o total de agora (pedidos não cancelados + taxa). */
const tabsByTable = (open: OpenTabRow[]) =>
  new Map(open.map((t) => [t.tableId, { tab: t, totals: tabTotals(t) }]));

/**
 * Modo Comanda (US3-6): por mesa, quantas comandas abertas têm pedido não cancelado feito nela e a
 * soma desses pedidos. A comanda que pediu em duas mesas entra nas duas, cada uma só com o que pediu
 * ali; o pedido do celular, sem mesa, não entra em nenhuma.
 */
function cardsByTable(open: OpenTabRow[]) {
  const byTable = new Map<string, { count: number; amount: Decimal }>();
  for (const tab of open) {
    const here = new Map<string, Decimal>();
    for (const o of tab.orders)
      if (o.status !== "CANCELLED" && o.tableId !== null)
        here.set(o.tableId, (here.get(o.tableId) ?? d(0)).plus(o.total));
    for (const [tableId, amount] of here) {
      const sum = byTable.get(tableId) ?? { count: 0, amount: d(0) };
      byTable.set(tableId, { count: sum.count + 1, amount: sum.amount.plus(amount) });
    }
  }
  return byTable;
}

/** A conta aberta de uma comanda (só as de comanda chegam aqui). */
const cardView = (t: OpenTabRow): StaffCardView => ({
  number: t.cardNumber!,
  label: cardLabel(t.cardNumber!),
  tabId: t.id,
  total: tabTotals(t).total.toFixed(2),
});

/** Grade de mesas ativas (US1-1): conta aberta, total, há quanto tempo e prontos para levar. */
export async function listTablesForStaff(
  deps: Deps,
  ctx: RequestContext,
): Promise<Result<{ qrOrdersOff: boolean; tables: StaffTableView[] }>> {
  const allowed = await authorize(deps, ctx, "order.place", ENTITY);
  if (!allowed.ok) return allowed;
  return deps.tenant(ctx.restaurantId, async (repos) => {
    const settings = await repos.orderingSettings.get();
    const tables = await repos.tables.list(false);
    const open = await repos.tabs.listOpen();
    const ready = await repos.orders.listByStatus(["READY"]);
    const tabs = tabsByTable(open);
    const cards = settings.tabMode === "CARD" ? cardsByTable(open) : null;
    return ok({
      qrOrdersOff: !settings.acceptingQrOrders,
      tables: tables.map((t) => {
        const tab = tabs.get(t.id);
        const here = cards?.get(t.id);
        return {
          id: t.id,
          name: t.name,
          tab: tab
            ? {
                id: tab.tab.id,
                openedAt: tab.tab.openedAt.toISOString(),
                total: tab.totals.total.toFixed(2),
              }
            : null,
          ...(cards && { cards: here ? { count: here.count, amount: here.amount.toFixed(2) } : null }),
          readyCount: ready.filter((o) => o.tableId === t.id).length,
        };
      }),
    });
  });
}

/** Mesa ativa do restaurante, ou o erro que a tela do garçom mostra. */
async function activeTable(repos: Repos, tableId: string) {
  const table = UUID.test(tableId) ? await repos.tables.get(tableId) : null;
  if (!table) return err("NOT_FOUND");
  if (!table.active) return err("STAFF_TABLE_INACTIVE", undefined, { tableName: table.name });
  return ok(table);
}

/**
 * Cardápio da equipe (FR-003): o do cliente, com o esgotado de hoje apagado no fim da seção e sem
 * adicionais nem retiradas (não pode ir ao carrinho).
 */
async function staffMenu(repos: Repos, today: string): Promise<CustomerMenu<StaffMenuProduct>> {
  const grouped = buildStaffMenu(await repos.menuBoard.sections(), await repos.menuBoard.products(), today);
  const catalog = await repos.menu.catalog(
    menuProducts(grouped).map((r) => r.id),
    today,
  );
  const sections = grouped.sections
    .map((s) => ({
      ...s,
      products: s.products.flatMap((r): StaffMenuProduct[] => staffProduct(r, catalog.get(r.id))),
    }))
    .filter((s) => s.products.length > 0);
  return { showSectionTitles: grouped.showSectionTitles, sections };
}

/** Cardápio da mesa para o garçom (US1-2). */
export async function getStaffMenu(
  deps: Deps,
  ctx: RequestContext,
  tableId: string,
): Promise<Result<StaffMenuView>> {
  const allowed = await authorize(deps, ctx, "order.place", ENTITY);
  if (!allowed.ok) return allowed;
  return deps.tenant(ctx.restaurantId, async (repos) => {
    const table = await activeTable(repos, tableId);
    if (!table.ok) return table;
    const settings = await repos.orderingSettings.get();
    // Modo Comanda: as comandas que já pediram nesta mesa, para escolher no envio (spec 021, US3-2).
    const cards = settings.tabMode === "CARD" ? (await repos.tabs.openAtTable(tableId)).map(cardView) : null;
    const tab = cards ? null : await repos.tabs.openForTable(tableId);
    const menu = await staffMenu(repos, businessDay(deps.clock.now(), settings.timezone));
    return ok({
      table: { id: table.value.id, name: table.value.name },
      tab: tab ? { id: tab.id, total: tabTotals(tab).total.toFixed(2) } : null,
      ...(cards && { cards }),
      ...(settings.noCards && { noCards: settings.noCards }),
      qrOrdersOff: !settings.acceptingQrOrders,
      ...menu,
    });
  });
}

const againOf = (l: OrderRecord["lines"][number]): AgainLine => ({
  recipeId: l.recipeId,
  quantity: l.quantity,
  addons: l.addons,
  removals: l.removals,
  kitchenNote: l.kitchenNote,
});

/** O pedido da equipe sempre tem mesa (`orders_owner_shape`, spec 021). */
const stored = (o: OrderRecord): StaffRequest => ({
  tableId: o.tableId!,
  cardNumber: o.cardNumber,
  lines: o.lines.map(againOf),
});

/**
 * Lê a comanda no envio do garçom (spec 021, US3-2 e US3-5): pelo código do cartão (câmera) ou pelo
 * número digitado. Devolve a conta aberta dela agora, para o aviso de conta fechada no envio.
 */
export async function peekCard(deps: Deps, ctx: RequestContext, raw: unknown): Promise<Result<CardPeek>> {
  const allowed = await authorize(deps, ctx, "order.place", ENTITY);
  if (!allowed.ok) return allowed;
  const input = parseCardInput(raw);
  if (!input.ok) return input;
  return deps.tenant(ctx.restaurantId, async (repos) => {
    const card = await usableCard(repos, input.value);
    if (!card.ok) return card;
    const { number, openTab } = card.value;
    return ok({ number, label: cardLabel(number), tabId: openTab?.id ?? null });
  });
}

/**
 * Lança o pedido da mesa (FR-004 a FR-007, FR-011). Mesmas conferências do QR code, sem acesso, sem
 * o limite de 10 pedidos e sem a chave do QR code. O mesmo envio devolve o mesmo pedido; com outro
 * conteúdo, `REQUEST_REUSED`.
 */
export async function placeStaffOrder(
  deps: Deps,
  ctx: RequestContext,
  raw: unknown,
): Promise<Result<PlaceStaffOrderResult>> {
  const allowed = await authorize(deps, ctx, "order.place", ENTITY);
  if (!allowed.ok) return allowed;
  const input = parseStaffOrderInput(raw);
  if (!input.ok) return input;
  const { tableId, clientRequestId, tabIdSeen } = input.value;
  const requested: StaffRequest = {
    tableId,
    cardNumber: input.value.card?.number ?? null,
    lines: input.value.lines.map((l) => ({
      recipeId: l.recipeId,
      quantity: l.quantity,
      addons: l.addons.map((a) => ({ addonId: a.addonId, times: a.times })),
      removals: l.removals,
      kitchenNote: l.kitchenNote?.trim() || null,
    })),
  };
  const answer = (o: OrderRecord): Result<PlaceStaffOrderResult> =>
    sameRequest(stored(o), requested)
      ? ok({
          orderId: o.id,
          number: o.number,
          total: o.total.toFixed(2),
          tableName: o.tableName!,
          ...(o.cardNumber !== null && { cardLabel: cardLabel(o.cardNumber) }),
          previousTabClosed: tabIdSeen !== null && tabIdSeen !== o.tabId,
        })
      : err("REQUEST_REUSED");

  return deps.tenant(ctx.restaurantId, async (repos) => {
    const same = await repos.orders.findStaffByClientRequest(ctx.userId, clientRequestId);
    if (same) return answer(same);
    const table = await activeTable(repos, tableId);
    if (!table.ok) return table;
    // Modo Comanda: a conta é da comanda (spec 021, US3-4); o modo é conferido ao gravar.
    let card: TabCardRow | null = null;
    if (input.value.card) {
      const found = await usableCard(repos, input.value.card);
      if (!found.ok) return found;
      card = found.value;
    }

    const lines = [];
    for (const [i, l] of input.value.lines.entries()) {
      const note = checkKitchenNote(l.kitchenNote);
      if (!note.ok) return err("NOTE_TOO_LONG", `lines.${i}.kitchenNote`);
      lines.push({ ...l, kitchenNote: note.value });
    }
    const now = deps.clock.now();
    const today = businessDay(now, (await repos.orderingSettings.get()).timezone);
    const catalog = await repos.menu.catalog(
      lines.map((l) => l.recipeId),
      today,
    );
    const priced = checkOrder(lines, catalog, 0);
    if (!priced.ok) return priced;

    const result = await saveOrder(deps, repos, {
      tableId,
      cardId: card?.id ?? null,
      origin: { source: "STAFF", placedBy: ctx.userId },
      clientRequestId,
      businessDay: today,
      now,
      lines: priced.value,
    });
    if (!result.ok) return result;
    const saved = result.value;
    if (!saved) {
      // Outro toque com o mesmo envio chegou primeiro.
      // O índice único só recusa quando o mesmo (pessoa, envio) já está gravado: ele existe.
      return answer((await repos.orders.findStaffByClientRequest(ctx.userId, clientRequestId))!);
    }
    await repos.audit.record({
      entity: ENTITY,
      entityId: saved.orderId,
      action: "CREATE",
      changes: {
        source: "STAFF",
        tableId,
        number: saved.number,
        total: saved.total.toFixed(2),
        ...(card && { card: card.number }),
      },
      userId: ctx.userId,
      origin: ctx.origin,
    });
    return ok({
      orderId: saved.orderId,
      number: saved.number,
      total: saved.total.toFixed(2),
      tableName: table.value.name,
      ...(card && { cardLabel: cardLabel(card.number) }),
      previousTabClosed: tabIdSeen !== null && tabIdSeen !== saved.tabId,
    });
  });
}

/**
 * Pedidos da mesa (US3, FR-009): os da conta aberta, de todas as origens, mais novo primeiro. No modo
 * Comanda (spec 021, US3-7), os feitos nesta mesa nas comandas abertas, cada um com a comanda, e a
 * conta de cada comanda que pediu aqui.
 */
export async function listTableOrders(
  deps: Deps,
  ctx: RequestContext,
  tableId: string,
): Promise<Result<TableOrdersView>> {
  const allowed = await authorize(deps, ctx, "order.place", ENTITY);
  if (!allowed.ok) return allowed;
  return deps.tenant(ctx.restaurantId, async (repos): Promise<Result<TableOrdersView>> => {
    const table = UUID.test(tableId) ? await repos.tables.get(tableId) : null;
    if (!table) return err("NOT_FOUND");
    const view = { table: { id: table.id, name: table.name } };
    // A conta da mesa ou as das comandas que pediram aqui: uma consulta, sem ler o modo.
    const tabs = await repos.tabs.openAtTable(tableId);
    if (!tabs.length) return ok({ ...view, tab: null, orders: [] });
    const who = {
      userId: ctx.userId,
      canCancel: can(ctx.roles, "order.cancel"),
      canCancelOwn: can(ctx.roles, "order.cancel_own"),
    };
    const canDeliver = can(ctx.roles, "order.deliver");
    const orderView = (o: OrderRecord): TableOrderView => {
      const scope = cancelScope(o, who);
      return {
        id: o.id,
        number: o.number,
        submittedAt: o.submittedAt.toISOString(),
        source: o.source,
        placedById: o.placedById,
        placedByName: o.placedByName,
        status: o.status,
        total: o.total.toFixed(2),
        version: o.version,
        canCancel: scope === "OWN" || (scope === "ANY" && o.status === "RECEIVED"),
        canDeliver: canDeliver && o.status === "READY",
        lines: o.lines.map((l) => ({
          quantity: l.quantity,
          productName: l.productName,
          changes: l.changes,
          kitchenNote: l.kitchenNote,
          again: againOf(l),
        })),
      };
    };

    const tab = tabs[0]!;
    if (tab.cardId !== null) {
      const orders = await repos.orders.listOpenCardsAtTable(tableId);
      return ok({
        ...view,
        tab: null,
        cards: tabs.map(cardView),
        orders: [...orders].reverse().map((o) => ({ ...orderView(o), cardLabel: cardLabel(o.cardNumber!) })),
      });
    }
    const orders = await repos.orders.listForTab(tab.id);
    const payments = activePayments(await repos.tabs.payments(tab.id));
    const totals = tabTotals({
      orders,
      payments,
      serviceRate: tab.serviceRate,
      serviceWaived: tab.serviceWaived,
      // Cortesias e desconto da conta (spec 024): o garçom leva o total certo.
      courtesy: tab.courtesy,
      discount: tab.discount,
    });
    return ok({
      ...view,
      tab: {
        id: tab.id,
        subtotal: totals.subtotal.toFixed(2),
        serviceCharge: totals.serviceCharge.toFixed(2),
        total: totals.total.toFixed(2),
        paid: totals.paid.toFixed(2),
        remaining: totals.remaining.toFixed(2),
      },
      orders: [...orders].reverse().map(orderView),
    });
  });
}

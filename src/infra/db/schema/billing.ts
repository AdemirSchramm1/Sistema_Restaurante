import { sql } from "drizzle-orm";
import {
  boolean,
  smallint,
  check,
  date,
  foreignKey,
  index,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { base, editable } from "./common";
import { diningTables, orderLines, tabCards } from "./ordering";
import { cashSessions } from "./cash";

/** Conta da mesa e pagamentos (feature 011, specs/011-fechamento-conta-mesa/data-model.md). */

export const tabStatusEnum = pgEnum("tab_status", ["OPEN", "CLOSED"]);
export const paymentMethodEnum = pgEnum("payment_method", [
  "CASH",
  "PIX",
  "DEBIT_CARD",
  "CREDIT_CARD",
  "OTHER",
]);
export const tabEventKindEnum = pgEnum("tab_event_kind", [
  "OPENED",
  "PAYMENT_ADDED",
  "PAYMENT_REMOVED",
  "SERVICE_WAIVED",
  "SERVICE_RESTORED",
  "CLOSED",
  "REOPENED",
  "COURTESY_GIVEN",
  "COURTESY_REMOVED",
  "DISCOUNT_SET",
  "DISCOUNT_REMOVED",
]);
/** Desconto da conta em reais ou em porcentagem (spec 024). */
export const tabDiscountKindEnum = pgEnum("tab_discount_kind", ["AMOUNT", "PERCENT"]);

/**
 * Conta da mesa ou da comanda (spec 021): abre no primeiro pedido e recebe os pedidos até fechar. Uma
 * aberta por mesa e uma por comanda. Ao fechar guarda quem, quando, o dia local e os valores (retrato
 * para a consulta).
 */
export const tableTabs = pgTable(
  "table_tabs",
  {
    ...base,
    ...editable,
    /** Dono da conta: a mesa (modo "Conta por mesa") ou a comanda (modo "Comanda"), nunca os dois. */
    tableId: uuid("table_id").references(() => diningTables.id),
    /** Do mesmo restaurante da conta (`table_tabs_card_fk`, validação da 021). */
    cardId: uuid("card_id"),
    status: tabStatusEnum("status").notNull().default("OPEN"),
    openedAt: timestamp("opened_at", { withTimezone: true }).notNull(),
    /** Copiada do restaurante ao abrir; nula = sem taxa. */
    serviceRate: numeric("service_rate", { precision: 5, scale: 2 }),
    serviceWaived: boolean("service_waived").notNull().default(false),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    closedBy: uuid("closed_by"),
    closedDay: date("closed_day", { mode: "string" }),
    subtotal: numeric("subtotal", { precision: 12, scale: 2 }),
    serviceCharge: numeric("service_charge", { precision: 12, scale: 2 }),
    total: numeric("total", { precision: 12, scale: 2 }),
    /** Turno do caixa aberto quando a conta fechou (spec 014); nulo antes da 014 e na conta de R$ 0,00. */
    cashSessionId: uuid("cash_session_id").references(() => cashSessions.id),
    /** Desconto ativo da conta (spec 024): os três juntos ou nenhum. */
    discountKind: tabDiscountKindEnum("discount_kind"),
    discountValue: numeric("discount_value", { precision: 12, scale: 2 }),
    discountReason: text("discount_reason"),
    /** Retrato do fechamento (spec 024): desconto e cortesias em reais; zero na conta aberta. */
    discount: numeric("discount", { precision: 12, scale: 2 }).notNull().default("0"),
    courtesy: numeric("courtesy", { precision: 12, scale: 2 }).notNull().default("0"),
  },
  (t) => [
    index("table_tabs_cash_session").on(t.cashSessionId),
    uniqueIndex("table_tabs_one_open")
      .on(t.restaurantId, t.tableId)
      .where(sql`status = 'OPEN'`),
    // Só as contas de comanda: as consultas do modo mesa não ganham um índice novo para escolher.
    uniqueIndex("table_tabs_one_open_card")
      .on(t.restaurantId, t.cardId)
      .where(sql`status = 'OPEN' and card_id is not null`),
    index("table_tabs_card")
      .on(t.restaurantId, t.cardId, t.closedDay)
      .where(sql`card_id is not null`),
    foreignKey({
      name: "table_tabs_card_fk",
      columns: [t.cardId, t.restaurantId],
      foreignColumns: [tabCards.id, tabCards.restaurantId],
    }),
    check("table_tabs_one_owner", sql`num_nonnulls(table_id, card_id) = 1`),
    index("table_tabs_closed_day").on(t.restaurantId, t.closedDay),
    check("table_tabs_service_rate", sql`service_rate between 0 and 20`),
    check(
      "table_tabs_closed",
      sql`num_nonnulls(closed_at, closed_by, closed_day, subtotal, service_charge, total) = case when status = 'CLOSED' then 6 else 0 end`,
    ),
    check("table_tabs_total", sql`total = subtotal - courtesy - discount + service_charge`),
    check("table_tabs_reductions", sql`discount >= 0 and courtesy >= 0`),
    check(
      "table_tabs_discount",
      sql`num_nonnulls(discount_kind, discount_value, discount_reason) in (0, 3)`,
    ),
    check(
      "table_tabs_discount_value",
      sql`discount_value > 0 and (discount_kind <> 'PERCENT' or discount_value <= 100)`,
    ),
    check("table_tabs_discount_reason", sql`char_length(discount_reason) between 1 and 140`),
  ],
);

/** Pagamento: só inserção. Tirar é outra linha (`tab_payment_removals`). */
export const tabPayments = pgTable(
  "tab_payments",
  {
    ...base,
    tabId: uuid("tab_id")
      .notNull()
      .references(() => tableTabs.id),
    method: paymentMethodEnum("method").notNull(),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    received: numeric("received", { precision: 12, scale: 2 }),
    change: numeric("change", { precision: 12, scale: 2 }),
    clientRequestId: uuid("client_request_id").notNull(),
    /** Turno do caixa em que entrou (spec 014). Obrigatório em linha nova; nulo só nas de antes da 014. */
    cashSessionId: uuid("cash_session_id").references(() => cashSessions.id),
  },
  (t) => [
    index("tab_payments_cash_session").on(t.cashSessionId, t.method),
    check("tab_payments_cash_session", sql`cash_session_id is not null`),
    uniqueIndex("tab_payments_client_request").on(t.tabId, t.clientRequestId),
    check("tab_payments_amount", sql`amount > 0`),
    check("tab_payments_by", sql`created_by is not null`),
    check(
      "tab_payments_cash",
      sql`case when method = 'CASH' then received is not null and change >= 0 and received = amount + change else received is null and change is null end`,
    ),
  ],
);

/** Pagamento tirado (lançado errado): só inserção, uma vez por pagamento. */
export const tabPaymentRemovals = pgTable(
  "tab_payment_removals",
  {
    ...base,
    paymentId: uuid("payment_id")
      .notNull()
      .references(() => tabPayments.id),
    /** Turno do caixa em que foi tirado (spec 014). Obrigatório em linha nova. */
    cashSessionId: uuid("cash_session_id").references(() => cashSessions.id),
  },
  (t) => [
    index("tab_payment_removals_cash_session").on(t.cashSessionId),
    check("tab_payment_removals_cash_session", sql`cash_session_id is not null`),
    uniqueIndex("tab_payment_removals_payment").on(t.paymentId),
    check("tab_payment_removals_by", sql`created_by is not null`),
  ],
);

/** Histórico da conta: só inserção. */
export const tabEvents = pgTable(
  "tab_events",
  {
    ...base,
    tabId: uuid("tab_id")
      .notNull()
      .references(() => tableTabs.id),
    kind: tabEventKindEnum("kind").notNull(),
    reason: text("reason"),
    details: jsonb("details"),
    userId: uuid("user_id"),
    at: timestamp("at", { withTimezone: true }).notNull(),
  },
  (t) => [
    index("tab_events_tab").on(t.tabId, t.at),
    // Motivo em reabrir, dar cortesia e dar desconto (spec 024); `::text` deixa usar os valores novos
    // do enum na mesma migração.
    check(
      "tab_events_reason",
      sql`(kind::text in ('REOPENED', 'COURTESY_GIVEN', 'DISCOUNT_SET')) = (reason is not null)`,
    ),
    check("tab_events_reason_length", sql`char_length(reason) between 1 and 140`),
    check("tab_events_user", sql`kind = 'OPENED' or user_id is not null`),
  ],
);

/**
 * Cortesia de uma linha de pedido (spec 024): a quantidade da linha que o cliente não paga. Uma ativa
 * por linha; tirar só grava quem e quando (únicas colunas com UPDATE), e a linha pode ganhar outra.
 */
export const tabCourtesies = pgTable(
  "tab_courtesies",
  {
    ...base,
    tabId: uuid("tab_id")
      .notNull()
      .references(() => tableTabs.id),
    orderLineId: uuid("order_line_id")
      .notNull()
      .references(() => orderLines.id),
    quantity: smallint("quantity").notNull(),
    reason: text("reason").notNull(),
    removedAt: timestamp("removed_at", { withTimezone: true }),
    removedBy: uuid("removed_by"),
  },
  (t) => [
    index("tab_courtesies_tab").on(t.tabId),
    uniqueIndex("tab_courtesies_one_active").on(t.orderLineId).where(sql`removed_at is null`),
    check("tab_courtesies_quantity", sql`quantity between 1 and 20`),
    check("tab_courtesies_reason", sql`char_length(reason) between 1 and 140`),
    check("tab_courtesies_by", sql`created_by is not null`),
    check("tab_courtesies_removed", sql`num_nonnulls(removed_at, removed_by) in (0, 2)`),
  ],
);

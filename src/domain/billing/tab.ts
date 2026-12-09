import { d, type Decimal } from "../shared/decimal";
import { err, ok, type Result } from "../shared/result";
import type { OrderStatus } from "../ordering/order";
import { serviceCharge } from "./service-charge";
import { PAYMENT_METHODS, type PaymentMethod } from "./payment";
import { discountAmount, type TabDiscount } from "./discount";

/** O que a conta precisa saber de cada pedido e de cada pagamento (spec 011). */
export type TabOrder = { status: OrderStatus; total: Decimal };
export type TabPayment = { amount: Decimal; removed: boolean };
export type TabTotals = {
  subtotal: Decimal;
  /** Cortesias ativas de pedidos não cancelados (spec 024). */
  courtesy: Decimal;
  /** Desconto da conta, já em reais (spec 024). */
  discount: Decimal;
  serviceCharge: Decimal;
  total: Decimal;
  paid: Decimal;
  remaining: Decimal;
};
/** Por que a conta ainda não fecha; a tela mostra todos de uma vez. */
export type CloseBlocker = "REMAINING_NOT_ZERO" | "PENDING_ORDERS";

const PENDING: readonly OrderStatus[] = ["RECEIVED", "PREPARING", "READY"];

/** Pedido que ainda vai sair da cozinha ou chegar à mesa: entra no total, mas segura o fechamento. */
export const isPendingOrder = (status: OrderStatus): boolean => PENDING.includes(status);

const sum = (values: readonly Decimal[]) => values.reduce((a, b) => a.plus(b), d(0));

/**
 * Subtotal = pedidos não cancelados; pago = pagamentos não tirados (FR-002). Desde a spec 024:
 * base = subtotal − cortesias; desconto sobre a base; taxa sobre base − desconto; total = base −
 * desconto + taxa. Falta = total − pago; negativa só se um pedido for cancelado depois de pago: a
 * conta não fecha até tirar o pagamento a mais.
 */
export function tabTotals(input: {
  orders: readonly TabOrder[];
  payments: readonly TabPayment[];
  serviceRate: Decimal | null;
  serviceWaived: boolean;
  courtesy?: Decimal;
  discount?: TabDiscount | null;
}): TabTotals {
  const subtotal = sum(input.orders.filter((o) => o.status !== "CANCELLED").map((o) => o.total));
  const courtesy = input.courtesy ?? d(0);
  const base = subtotal.minus(courtesy);
  const discount = discountAmount(base, input.discount ?? null);
  const charged = base.minus(discount);
  const charge = serviceCharge(charged, input.serviceRate, input.serviceWaived);
  const total = charged.plus(charge);
  const paid = sum(input.payments.filter((p) => !p.removed).map((p) => p.amount));
  return { subtotal, courtesy, discount, serviceCharge: charge, total, paid, remaining: total.minus(paid) };
}

const pendingCount = (orders: readonly { status: OrderStatus }[]) =>
  orders.filter((o) => isPendingOrder(o.status)).length;

/** Todos os motivos que seguram o fechamento (FR-004). */
export function closeBlockers(totals: TabTotals, orders: readonly { status: OrderStatus }[]): CloseBlocker[] {
  const out: CloseBlocker[] = [];
  if (!totals.remaining.isZero()) out.push("REMAINING_NOT_ZERO");
  if (pendingCount(orders) > 0) out.push("PENDING_ORDERS");
  return out;
}

/** Fecha só com falta R$ 0,00 e nenhum pedido em Recebido, Em preparo ou Pronto (FR-004). */
export function checkClose(totals: TabTotals, orders: readonly { status: OrderStatus }[]): Result<void> {
  if (!totals.remaining.isZero())
    return err("REMAINING_NOT_ZERO", undefined, { remaining: totals.remaining.toFixed(2) });
  const pending = pendingCount(orders);
  if (pending > 0) return err("PENDING_ORDERS", undefined, { pending });
  return ok(undefined);
}

export const REOPEN_REASON_MAX = 140;

/** Reabrir pede o motivo, de 1 a 140 letras (spec 011, US6). */
export function checkReopenReason(reason: string): Result<string> {
  const text = reason.trim();
  if (!text) return err("REASON_REQUIRED", "reason");
  if (text.length > REOPEN_REASON_MAX) return err("NOTE_TOO_LONG", "reason");
  return ok(text);
}

/**
 * Resumo das contas fechadas no período (US6): total da taxa, dos descontos e das cortesias (spec
 * 024), total geral e o que entrou por forma de pagamento (já sem os tirados), na ordem da lista de
 * formas.
 */
export function closedSummary(
  tabs: readonly { serviceCharge: Decimal; total: Decimal; discount?: Decimal; courtesy?: Decimal }[],
  paid: readonly { method: PaymentMethod; amount: Decimal }[],
): {
  byMethod: { method: PaymentMethod; amount: Decimal }[];
  serviceCharge: Decimal;
  discount: Decimal;
  courtesy: Decimal;
  total: Decimal;
} {
  const byMethod = PAYMENT_METHODS.flatMap((method) => {
    const amounts = paid.filter((p) => p.method === method).map((p) => p.amount);
    return amounts.length ? [{ method, amount: sum(amounts) }] : [];
  });
  return {
    byMethod,
    serviceCharge: sum(tabs.map((t) => t.serviceCharge)),
    discount: sum(tabs.map((t) => t.discount ?? d(0))),
    courtesy: sum(tabs.map((t) => t.courtesy ?? d(0))),
    total: sum(tabs.map((t) => t.total)),
  };
}

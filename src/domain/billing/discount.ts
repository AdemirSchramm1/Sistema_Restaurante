import { d, Decimal } from "../shared/decimal";
import { err, ok, type Result } from "../shared/result";

/** Desconto da conta e cortesia por linha (spec 024). Nada aqui mexe em estoque nem pagamento. */

export const DISCOUNT_KINDS = ["AMOUNT", "PERCENT"] as const;
export type DiscountKind = (typeof DISCOUNT_KINDS)[number];
export type TabDiscount = { kind: DiscountKind; value: Decimal };

export const isDiscountKind = (v: unknown): v is DiscountKind =>
  (DISCOUNT_KINDS as readonly unknown[]).includes(v);

/** Quanto o caixa pode dar sem o gerente, em % do subtotal (US3-1). */
export const DEFAULT_CASHIER_DISCOUNT_LIMIT = d(10);
const HUNDRED = d(100);

const cents = (v: Decimal) => v.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
const twoPlaces = (v: Decimal) => v.decimalPlaces() <= 2;

/** R$: maior que zero, até 2 casas. %: de 0,01 a 100, até 2 casas (US2-3). */
export function checkDiscount(input: { kind: DiscountKind; value: Decimal }): Result<TabDiscount> {
  if (!isDiscountKind(input.kind)) return err("VALIDATION", "kind");
  const v = input.value;
  if (!v.gt(0) || !twoPlaces(v) || (input.kind === "PERCENT" && v.gt(HUNDRED)))
    return err("INVALID_DISCOUNT", "value");
  return ok({ kind: input.kind, value: v });
}

/**
 * Valor do desconto sobre a base (subtotal − cortesias). Em %: base × % ÷ 100, em centavos, meio
 * centavo para cima. Em R$: o valor, nunca acima da base (pedido cancelado depois do desconto).
 */
export function discountAmount(base: Decimal, discount: TabDiscount | null): Decimal {
  if (!discount) return d(0);
  if (discount.kind === "PERCENT") return cents(base.times(discount.value).dividedBy(HUNDRED));
  return Decimal.min(discount.value, base);
}

/** Ao dar: desconto em R$ acima da base é recusado, com a base (US2-3). */
export function checkDiscountFits(base: Decimal, discount: TabDiscount): Result<void> {
  if (discount.kind === "AMOUNT" && discount.value.gt(base))
    return err("DISCOUNT_ABOVE_BASE", "value", { base: base.toFixed(2) });
  return ok(undefined);
}

/** Valor da cortesia = preço unitário da linha (com adicionais) × quantidade (US1-2). */
export const courtesyAmount = (unitPrice: Decimal, quantity: number): Decimal => unitPrice.times(quantity);

/** De 1 até a quantidade da linha (US1-1). */
export function checkCourtesyQuantity(quantity: number, lineQuantity: number): Result<number> {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > lineQuantity)
    return err("INVALID_QUANTITY", "quantity");
  return ok(quantity);
}

/** Limite do caixa: de 0 a 100, até 2 casas (US3-1). */
export function checkDiscountLimit(limit: Decimal): Result<Decimal> {
  if (limit.lt(0) || limit.gt(HUNDRED) || !twoPlaces(limit)) return err("INVALID_LIMIT", "limit");
  return ok(limit);
}

/**
 * O caixa dá cortesias + desconto até subtotal × limite ÷ 100, em centavos (US3-2). Recusa com o
 * limite e o máximo em reais, para a tela dizer "O caixa pode dar até 10% desta conta (R$ 6,80)".
 */
export function checkCashierLimit(input: {
  subtotal: Decimal;
  courtesy: Decimal;
  discount: Decimal;
  limit: Decimal;
}): Result<void> {
  const max = cents(input.subtotal.times(input.limit).dividedBy(HUNDRED));
  if (input.courtesy.plus(input.discount).gt(max))
    return err("DISCOUNT_LIMIT", undefined, { limit: input.limit.toString(), max: max.toFixed(2) });
  return ok(undefined);
}

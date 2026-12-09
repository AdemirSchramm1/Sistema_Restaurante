import { describe, expect, it } from "vitest";
import { d } from "../shared/decimal";
import {
  DEFAULT_CASHIER_DISCOUNT_LIMIT,
  DISCOUNT_KINDS,
  checkCashierLimit,
  checkCourtesyQuantity,
  checkDiscount,
  checkDiscountFits,
  checkDiscountLimit,
  courtesyAmount,
  discountAmount,
  isDiscountKind,
} from "./discount";

const code = (r: { ok: boolean; error?: { code: string } }) => (r.ok ? "OK" : r.error!.code);

describe("desconto da conta (spec 024, US2)", () => {
  it("tipos: R$ e %", () => {
    expect(DISCOUNT_KINDS).toEqual(["AMOUNT", "PERCENT"]);
    expect(isDiscountKind("PERCENT")).toBe(true);
    expect(isDiscountKind("OTHER")).toBe(false);
  });

  it("R$: maior que zero, até 2 casas", () => {
    expect(code(checkDiscount({ kind: "AMOUNT", value: d("5.00") }))).toBe("OK");
    expect(checkDiscount({ kind: "AMOUNT", value: d("5.00") })).toEqual({
      ok: true,
      value: { kind: "AMOUNT", value: d("5.00") },
    });
    expect(code(checkDiscount({ kind: "AMOUNT", value: d("0") }))).toBe("INVALID_DISCOUNT");
    expect(code(checkDiscount({ kind: "AMOUNT", value: d("-1") }))).toBe("INVALID_DISCOUNT");
    expect(code(checkDiscount({ kind: "AMOUNT", value: d("1.005") }))).toBe("INVALID_DISCOUNT");
    expect(code(checkDiscount({ kind: "AMOUNT", value: d("1000") }))).toBe("OK");
  });

  it("%: de 0,01 a 100, até 2 casas", () => {
    expect(code(checkDiscount({ kind: "PERCENT", value: d("0.01") }))).toBe("OK");
    expect(code(checkDiscount({ kind: "PERCENT", value: d("100") }))).toBe("OK");
    expect(code(checkDiscount({ kind: "PERCENT", value: d("100.01") }))).toBe("INVALID_DISCOUNT");
    expect(code(checkDiscount({ kind: "PERCENT", value: d("0") }))).toBe("INVALID_DISCOUNT");
    expect(code(checkDiscount({ kind: "PERCENT", value: d("12.345") }))).toBe("INVALID_DISCOUNT");
  });

  it("tipo desconhecido: VALIDATION no tipo", () => {
    const r = checkDiscount({ kind: "X" as never, value: d("1") });
    expect(code(r)).toBe("VALIDATION");
    if (!r.ok) expect(r.error.field).toBe("kind");
  });

  it("erro do valor aponta o campo valor", () => {
    const r = checkDiscount({ kind: "AMOUNT", value: d("0") });
    if (!r.ok) expect(r.error.field).toBe("value");
  });

  it("valor do desconto: % da base em centavos, meio centavo para cima", () => {
    expect(discountAmount(d("68.00"), { kind: "PERCENT", value: d("10") }).toFixed(2)).toBe("6.80");
    // 33,33 × 12,5% = 4,16625 → 4,17
    expect(discountAmount(d("33.33"), { kind: "PERCENT", value: d("12.5") }).toFixed(2)).toBe("4.17");
    // 0,05 × 50% = 0,025 → 0,03
    expect(discountAmount(d("0.05"), { kind: "PERCENT", value: d("50") }).toFixed(2)).toBe("0.03");
    expect(discountAmount(d("68.00"), { kind: "PERCENT", value: d("100") }).toFixed(2)).toBe("68.00");
  });

  it("valor do desconto em R$: o próprio valor, limitado à base", () => {
    expect(discountAmount(d("68.00"), { kind: "AMOUNT", value: d("5") }).toFixed(2)).toBe("5.00");
    expect(discountAmount(d("4.00"), { kind: "AMOUNT", value: d("5") }).toFixed(2)).toBe("4.00");
    expect(discountAmount(d("0"), { kind: "AMOUNT", value: d("5") }).toFixed(2)).toBe("0.00");
  });

  it("sem desconto: zero", () => {
    expect(discountAmount(d("68.00"), null).toFixed(2)).toBe("0.00");
  });

  it("desconto em R$ acima da base é recusado ao dar, com a base", () => {
    expect(code(checkDiscountFits(d("62.00"), { kind: "AMOUNT", value: d("62") }))).toBe("OK");
    const r = checkDiscountFits(d("62.00"), { kind: "AMOUNT", value: d("62.01") });
    expect(code(r)).toBe("DISCOUNT_ABOVE_BASE");
    if (!r.ok) expect(r.error).toMatchObject({ field: "value", details: { base: "62.00" } });
    expect(code(checkDiscountFits(d("62.00"), { kind: "PERCENT", value: d("100") }))).toBe("OK");
  });
});

describe("cortesia por linha (spec 024, US1)", () => {
  it("valor = preço unitário × quantidade", () => {
    expect(courtesyAmount(d("6.00"), 1).toFixed(2)).toBe("6.00");
    expect(courtesyAmount(d("12.50"), 3).toFixed(2)).toBe("37.50");
  });

  it("quantidade de 1 até a da linha, inteira", () => {
    expect(code(checkCourtesyQuantity(1, 2))).toBe("OK");
    expect(code(checkCourtesyQuantity(2, 2))).toBe("OK");
    expect(code(checkCourtesyQuantity(3, 2))).toBe("INVALID_QUANTITY");
    expect(code(checkCourtesyQuantity(0, 2))).toBe("INVALID_QUANTITY");
    expect(code(checkCourtesyQuantity(1.5, 2))).toBe("INVALID_QUANTITY");
    const r = checkCourtesyQuantity(0, 2);
    if (!r.ok) expect(r.error.field).toBe("quantity");
  });
});

describe("limite do caixa (spec 024, US3)", () => {
  it("todo restaurante começa com 10%", () => {
    expect(DEFAULT_CASHIER_DISCOUNT_LIMIT.toFixed(2)).toBe("10.00");
  });

  it("limite de 0 a 100, até 2 casas", () => {
    expect(code(checkDiscountLimit(d("0")))).toBe("OK");
    expect(code(checkDiscountLimit(d("100")))).toBe("OK");
    expect(code(checkDiscountLimit(d("12.5")))).toBe("OK");
    expect(code(checkDiscountLimit(d("100.01")))).toBe("INVALID_LIMIT");
    expect(code(checkDiscountLimit(d("-1")))).toBe("INVALID_LIMIT");
    expect(code(checkDiscountLimit(d("1.234")))).toBe("INVALID_LIMIT");
    expect(checkDiscountLimit(d("-1"))).toMatchObject({ ok: false, error: { field: "limit" } });
  });

  const limit = (courtesy: string, discount: string, l = "10") =>
    checkCashierLimit({ subtotal: d("68.00"), courtesy: d(courtesy), discount: d(discount), limit: d(l) });

  it("cortesias + desconto até subtotal × limite (centavos, meio para cima)", () => {
    expect(code(limit("0", "6.80"))).toBe("OK");
    expect(code(limit("6.00", "0.80"))).toBe("OK");
    const r = limit("0", "6.81");
    expect(code(r)).toBe("DISCOUNT_LIMIT");
    if (!r.ok) expect(r.error.details).toEqual({ limit: "10", max: "6.80" });
    expect(code(limit("6.00", "1.00"))).toBe("DISCOUNT_LIMIT");
  });

  it("limite 0: nada passa; limite 100: tudo", () => {
    const r = limit("0.01", "0", "0");
    expect(code(r)).toBe("DISCOUNT_LIMIT");
    if (!r.ok) expect(r.error.details).toEqual({ limit: "0", max: "0.00" });
    expect(code(limit("68.00", "0", "100"))).toBe("OK");
    expect(code(limit("0", "0", "0"))).toBe("OK");
  });

  it("limite com casas aparece como digitado", () => {
    const r = checkCashierLimit({
      subtotal: d("100"),
      courtesy: d("0"),
      discount: d("13"),
      limit: d("12.5"),
    });
    if (!r.ok) expect(r.error.details).toEqual({ limit: "12.5", max: "12.50" });
  });
});

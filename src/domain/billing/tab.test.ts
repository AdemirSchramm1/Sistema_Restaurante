import { describe, it, expect } from "vitest";
import {
  checkClose,
  checkReopenReason,
  closeBlockers,
  closedSummary,
  isPendingOrder,
  tabTotals,
  type TabTotals,
} from "./tab";
import { d } from "../shared/decimal";
import type { OrderStatus } from "../ordering/order";

const order = (status: OrderStatus, total: string) => ({ status, total: d(total) });
const pay = (amount: string, removed = false) => ({ amount: d(amount), removed });
const money = (t: TabTotals) =>
  Object.fromEntries(
    Object.entries(t).map(([k, v]) => [k, (v as { toFixed(n: number): string }).toFixed(2)]),
  );
const code = (r: { ok: boolean; error?: { code: string } }) => (r.ok ? "OK" : r.error!.code);

/** Mesa 12: 2 × X-Burger com queijo (R$ 68,00) e 1 Suco (R$ 9,00); um suco cancelado. */
const mesa12 = [order("DELIVERED", "68.00"), order("DELIVERED", "9.00"), order("CANCELLED", "9.00")];

describe("total da conta da mesa (spec 011, US1 e FR-002)", () => {
  it("subtotal soma os pedidos menos os cancelados; total = subtotal + taxa", () => {
    const t = tabTotals({ orders: mesa12, payments: [], serviceRate: d("10"), serviceWaived: false });
    expect(money(t)).toEqual({
      subtotal: "77.00",
      courtesy: "0.00",
      discount: "0.00",
      serviceCharge: "7.70",
      total: "84.70",
      paid: "0.00",
      remaining: "84.70",
    });
  });

  it("pedido ainda não entregue entra no total", () => {
    const t = tabTotals({
      orders: [order("RECEIVED", "68.00"), order("PREPARING", "9.00"), order("READY", "3.00")],
      payments: [],
      serviceRate: null,
      serviceWaived: false,
    });
    expect(t.subtotal.toFixed(2)).toBe("80.00");
    expect(t.total.toFixed(2)).toBe("80.00");
  });

  it("pago ignora pagamento tirado; falta = total − pago", () => {
    const t = tabTotals({
      orders: mesa12,
      payments: [pay("40.00"), pay("10.00", true), pay("4.70")],
      serviceRate: d("10"),
      serviceWaived: false,
    });
    expect(t.paid.toFixed(2)).toBe("44.70");
    expect(t.remaining.toFixed(2)).toBe("40.00");
  });

  it("taxa tirada da conta: total = subtotal", () => {
    const t = tabTotals({ orders: mesa12, payments: [], serviceRate: d("10"), serviceWaived: true });
    expect(t.serviceCharge.toFixed(2)).toBe("0.00");
    expect(t.total.toFixed(2)).toBe("77.00");
  });

  it("conta sem pedido nenhum: tudo zero", () => {
    const t = tabTotals({ orders: [], payments: [], serviceRate: d("10"), serviceWaived: false });
    expect(money(t)).toEqual({
      subtotal: "0.00",
      courtesy: "0.00",
      discount: "0.00",
      serviceCharge: "0.00",
      total: "0.00",
      paid: "0.00",
      remaining: "0.00",
    });
  });
});

describe("cortesia e desconto no total (spec 024, FR-003)", () => {
  /** 2 × Refrigerante (R$ 6,00) e 1 × Prato (R$ 56,00): subtotal R$ 68,00. */
  const conta = [order("DELIVERED", "12.00"), order("PREPARING", "56.00")];
  const totals = (extra: Partial<Parameters<typeof tabTotals>[0]>, payments: ReturnType<typeof pay>[] = []) =>
    tabTotals({ orders: conta, payments, serviceRate: d("10"), serviceWaived: false, ...extra });

  it("cortesia de 1 Refrigerante: subtotal 68,00, cortesias 6,00, serviço 6,20, total 68,20", () => {
    expect(money(totals({ courtesy: d("6.00") }))).toEqual({
      subtotal: "68.00",
      courtesy: "6.00",
      discount: "0.00",
      serviceCharge: "6.20",
      total: "68.20",
      paid: "0.00",
      remaining: "68.20",
    });
  });

  it("desconto de 10%: −6,80, serviço sobre 61,20 = 6,12, total 67,32", () => {
    const t = totals({ discount: { kind: "PERCENT", value: d("10") } });
    expect([t.discount, t.serviceCharge, t.total].map((v) => v.toFixed(2))).toEqual([
      "6.80",
      "6.12",
      "67.32",
    ]);
  });

  it("desconto de R$ 5,00: serviço 6,30, total 69,30", () => {
    const t = totals({ discount: { kind: "AMOUNT", value: d("5") } });
    expect([t.discount, t.serviceCharge, t.total].map((v) => v.toFixed(2))).toEqual([
      "5.00",
      "6.30",
      "69.30",
    ]);
  });

  it("desconto em % vale sobre o subtotal menos as cortesias", () => {
    const t = totals({ courtesy: d("6.00"), discount: { kind: "PERCENT", value: d("50") } });
    expect([t.discount, t.serviceCharge, t.total].map((v) => v.toFixed(2))).toEqual([
      "31.00",
      "3.10",
      "34.10",
    ]);
  });

  it("desconto em R$ maior que a base (pedido cancelado depois) fica igual à base", () => {
    const t = tabTotals({
      orders: [order("DELIVERED", "4.00"), order("CANCELLED", "56.00")],
      payments: [],
      serviceRate: d("10"),
      serviceWaived: false,
      discount: { kind: "AMOUNT", value: d("5") },
    });
    expect([t.discount, t.serviceCharge, t.total].map((v) => v.toFixed(2))).toEqual(["4.00", "0.00", "0.00"]);
  });

  it("tudo em cortesia: total R$ 0,00 e a conta fecha sem pagamento", () => {
    const t = totals({ courtesy: d("68.00") });
    expect(t.total.toFixed(2)).toBe("0.00");
    const delivered = conta.map((o) => ({ ...o, status: "DELIVERED" as const }));
    expect(code(checkClose(t, delivered))).toBe("OK");
  });

  it("sem taxa de serviço: total = subtotal − cortesias − desconto", () => {
    const t = tabTotals({
      orders: conta,
      payments: [pay("10.00")],
      serviceRate: null,
      serviceWaived: false,
      courtesy: d("6.00"),
      discount: { kind: "AMOUNT", value: d("2") },
    });
    expect([t.total, t.remaining].map((v) => v.toFixed(2))).toEqual(["60.00", "50.00"]);
  });

  it("pago acima do novo total: falta negativa", () => {
    const t = totals({ discount: { kind: "PERCENT", value: d("100") } }, [pay("10.00")]);
    expect(t.remaining.toFixed(2)).toBe("-10.00");
  });
});

describe("fechar a conta (spec 011, US2 e FR-004)", () => {
  const totals = (payments: ReturnType<typeof pay>[], orders = mesa12) =>
    tabTotals({ orders, payments, serviceRate: null, serviceWaived: false });

  it("Recebido, Em preparo e Pronto estão em aberto; Entregue e Cancelado não", () => {
    expect((["RECEIVED", "PREPARING", "READY"] as OrderStatus[]).every(isPendingOrder)).toBe(true);
    expect((["DELIVERED", "CANCELLED"] as OrderStatus[]).some(isPendingOrder)).toBe(false);
  });

  it("fecha com falta R$ 0,00 e todos os pedidos entregues ou cancelados", () => {
    expect(code(checkClose(totals([pay("77.00")]), mesa12))).toBe("OK");
  });

  it("ainda falta pagar: REMAINING_NOT_ZERO com quanto falta", () => {
    const r = checkClose(totals([pay("65.00")]), mesa12);
    expect(code(r)).toBe("REMAINING_NOT_ZERO");
    if (!r.ok) expect(r.error.details).toEqual({ remaining: "12.00" });
  });

  it("pedido ainda não entregue: PENDING_ORDERS com quantos", () => {
    const orders = [...mesa12, order("READY", "9.00"), order("PREPARING", "9.00")];
    const r = checkClose(totals([pay("95.00")], orders), orders);
    expect(code(r)).toBe("PENDING_ORDERS");
    if (!r.ok) expect(r.error.details).toEqual({ pending: 2 });
  });

  it("a tela recebe os dois motivos de uma vez", () => {
    const orders = [...mesa12, order("RECEIVED", "9.00")];
    expect(closeBlockers(totals([], orders), orders)).toEqual(["REMAINING_NOT_ZERO", "PENDING_ORDERS"]);
    expect(closeBlockers(totals([pay("77.00")]), mesa12)).toEqual([]);
  });

  it("conta com todos os pedidos cancelados fecha com R$ 0,00, sem pagamento", () => {
    const orders = [order("CANCELLED", "68.00")];
    expect(code(checkClose(totals([], orders), orders))).toBe("OK");
  });
});

describe("reabrir conta (spec 011, US6)", () => {
  it("motivo obrigatório, sem espaços nas pontas, até 140 letras", () => {
    expect(checkReopenReason("  Cliente pediu dois CPFs  ")).toEqual({
      ok: true,
      value: "Cliente pediu dois CPFs",
    });
    const empty = checkReopenReason("   ");
    expect(empty.ok ? null : [empty.error.code, empty.error.field]).toEqual(["REASON_REQUIRED", "reason"]);
    const long = checkReopenReason("x".repeat(141));
    expect(long.ok ? null : [long.error.code, long.error.field]).toEqual(["NOTE_TOO_LONG", "reason"]);
    expect(checkReopenReason("x".repeat(140)).ok).toBe(true);
  });
});

describe("resumo das contas fechadas (spec 011, US6)", () => {
  it("soma a taxa e o total; pagamentos por forma na ordem da lista, sem forma vazia", () => {
    const s = closedSummary(
      [
        { serviceCharge: d("7.70"), total: d("84.70") },
        { serviceCharge: d("0.90"), total: d("9.90") },
      ],
      [
        { method: "CREDIT_CARD", amount: d("9.90") },
        { method: "PIX", amount: d("50.00") },
        { method: "CASH", amount: d("34.70") },
      ],
    );
    expect(s.byMethod.map((x) => [x.method, x.amount.toFixed(2)])).toEqual([
      ["CASH", "34.70"],
      ["PIX", "50.00"],
      ["CREDIT_CARD", "9.90"],
    ]);
    expect([s.serviceCharge.toFixed(2), s.total.toFixed(2)]).toEqual(["8.60", "94.60"]);
  });

  it("sem contas, tudo zero", () => {
    const s = closedSummary([], []);
    expect([s.byMethod, s.serviceCharge.toFixed(2), s.total.toFixed(2)]).toEqual([[], "0.00", "0.00"]);
  });
});

describe("descontos e cortesias no resumo das contas fechadas (spec 024, US4-1)", () => {
  it("soma os descontos e as cortesias; conta sem os campos conta zero", () => {
    const s = closedSummary(
      [
        { serviceCharge: d("6.12"), total: d("67.32"), discount: d("6.80"), courtesy: d("0") },
        { serviceCharge: d("6.20"), total: d("68.20"), discount: d("0"), courtesy: d("6.00") },
        { serviceCharge: d("0.90"), total: d("9.90") },
      ],
      [],
    );
    expect([s.discount, s.courtesy, s.serviceCharge, s.total].map((v) => v.toFixed(2))).toEqual([
      "6.80",
      "6.00",
      "13.22",
      "145.42",
    ]);
  });
});

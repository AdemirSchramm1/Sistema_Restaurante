import { describe, it, expect, beforeEach } from "vitest";
import { ownerTestDb, testEnv, type TestEnv } from "../harness";
import { code, unwrap } from "../ordering/fixtures";
import { cashScenario, money, type CashScenario } from "./fixtures";
import { activeByMethod, expectedFromRows, sumText, total, version } from "./money-checks";
import { cancelOrder } from "../../../src/application/ordering/kitchen";
import { getTab, listTabs, reopenTab, setServiceWaived } from "../../../src/application/billing/tabs";
import { getCashSessionReport } from "../../../src/application/cash/reports";
import { salesReport } from "../../../src/application/cash/sales";
import { salesCsvRows } from "../../../src/actions/_sales-csv";
import { splitEvenly } from "../../../src/domain/billing/split";
import { PAYMENT_METHODS } from "../../../src/domain/billing/payment";
import { d, type Decimal } from "../../../src/domain/shared/decimal";

/**
 * Item 2 da lista de validação (2026-11-29): "o dinheiro sempre bate". Um dia inteiro do caixa com
 * taxa de serviço, taxa tirada, pedido cancelado antes e depois de pagar, pagamento tirado, conta
 * dividida, conta reaberta, conta de R$ 0,00, pagamento tirado em outro turno e conta que fica
 * aberta. No fim, cada número das telas Caixa, Contas fechadas, Turno e Vendas é refeito direto das
 * linhas do banco, centavo por centavo, e as telas têm de concordar entre si.
 */

const DAY = "2026-10-31";
const db = () => ownerTestDb().$client;

type Day = Awaited<ReturnType<typeof fullDay>>;

async function cancel(env: TestEnv, s: CashScenario, orderId: string) {
  unwrap(
    await cancelOrder(env.deps, s.m, {
      id: orderId,
      reason: "CUSTOMER_GAVE_UP",
      note: null,
      version: await version("orders", orderId),
    }),
  );
}

async function fullDay() {
  const env = testEnv();
  const s = await cashScenario(env);
  // Taxa de 10% para o dia; cada conta guarda a taxa de quando abriu.
  await db().query("update restaurants set service_charge_rate = 10 where id = $1", [s.m.restaurantId]);
  /** Cinco minutos depois, com um celular novo em cada mesa (a conta fechada encerra o acesso). */
  const step = async () => {
    env.clock.advance(5 * 60_000);
    await s.rescan("4");
    await s.rescan("12");
  };

  const s1 = await s.openSession("150.00");

  // Conta 1 (mesa 12), dividida por 3 em três formas: 2 X-Burger com 1 queijo + 1 Suco = R$ 73,00,
  // serviço R$ 7,30, total R$ 80,30.
  const t1 = await s.served("12", [s.burger(2, 1), s.juice(1)]);
  const t1View = unwrap(await getTab(env.deps, s.ana, t1.tabId));
  const parts = unwrap(splitEvenly(t1View.remaining, 3));
  unwrap(await s.pay(t1.tabId, "CASH", parts[0]!.toFixed(2), "50.00"));
  unwrap(await s.pay(t1.tabId, "PIX", parts[1]!.toFixed(2)));
  unwrap(await s.pay(t1.tabId, "CREDIT_CARD", parts[2]!.toFixed(2)));
  unwrap(await s.closeTabOf(t1.tabId));
  await step();

  // Conta 2 (mesa 4): um pedido cancelado antes de pagar, taxa tirada, pagamento errado tirado.
  const t2 = await s.served("4", [s.burger(1)]);
  const t2Juice = await s.place("4", [s.juice(2)]);
  await cancel(env, s, t2Juice.orderId);
  unwrap(
    await setServiceWaived(env.deps, s.ana, {
      tabId: t2.tabId,
      waived: true,
      version: await version("table_tabs", t2.tabId),
    }),
  );
  const wrong = unwrap(await s.pay(t2.tabId, "DEBIT_CARD", "25.00"));
  unwrap(await s.unpay(t2.tabId, wrong.paymentId));
  unwrap(await s.pay(t2.tabId, "DEBIT_CARD", "30.00"));
  unwrap(await s.closeTabOf(t2.tabId));
  await step();

  // Conta 3 (mesa 12): pagou tudo e depois um pedido foi cancelado; fica "Pago a mais" e não
  // fecha até tirar o pagamento e lançar o valor certo.
  const t3 = await s.served("12", [s.burger(1, 2)]);
  const t3Juice = await s.place("12", [s.juice(1)]);
  const overpaid = unwrap(await s.pay(t3.tabId, "CASH", "47.30", "50.00"));
  await cancel(env, s, t3Juice.orderId);
  const blocked = await s.closeTabOf(t3.tabId);
  unwrap(await s.unpay(t3.tabId, overpaid.paymentId));
  unwrap(await s.pay(t3.tabId, "CASH", "37.40", "40.00"));
  unwrap(await s.closeTabOf(t3.tabId));
  await step();

  // Conta 4 (mesa 4): fechada como "Outro", reaberta pelo gerente e paga de novo no Pix.
  const t4 = await s.served("4", [s.juice(1)]);
  unwrap(await s.pay(t4.tabId, "OTHER", "9.90"));
  unwrap(await s.closeTabOf(t4.tabId));
  unwrap(
    await reopenTab(env.deps, s.m, {
      tabId: t4.tabId,
      reason: "Era Pix",
      version: await version("table_tabs", t4.tabId),
    }),
  );
  const t4Payments = unwrap(await getTab(env.deps, s.ana, t4.tabId)).payments;
  unwrap(await s.unpay(t4.tabId, t4Payments[0]!.id));
  unwrap(await s.pay(t4.tabId, "PIX", "9.90"));
  unwrap(await s.closeTabOf(t4.tabId));
  await step();

  unwrap(await s.withdraw("100.00", "SAFE"));
  unwrap(await s.supply("20.00", "Moedas do cofre"));

  // Conta 5 (mesa 12): R$ 50,00 em dinheiro no turno 1; o resto fica para depois.
  const t5 = await s.served("12", [s.burger(3)]);
  const t5Cash = unwrap(await s.pay(t5.tabId, "CASH", "50.00"));
  await step();

  // Fecha o turno 1 com R$ 0,50 a menos do que o esperado (refeito à parte, abaixo).
  const s1Expected = (await expectedFromRows(s1))!;
  const s1Counted = s1Expected.minus("0.50");
  unwrap(await s.closeSession(s1, s1Counted.toFixed(2), { note: "Faltou troco" }));
  await step();

  // Turno 2 (Bruno) começa com o que ficou na gaveta.
  const s2 = await s.openSession(s1Counted.toFixed(2), s.bruno);
  // O cliente da conta 5 desistiu do dinheiro: tira o pagamento do turno 1 e paga tudo no crédito.
  unwrap(await s.unpay(t5.tabId, t5Cash.paymentId, s.bruno));
  unwrap(await s.pay(t5.tabId, "CREDIT_CARD", "99.00", null, s.bruno));
  unwrap(await s.closeTabOf(t5.tabId, s.bruno));
  await step();

  // Conta 6 (mesa 4): tudo cancelado; fecha com R$ 0,00 sem pagamento.
  const t6 = await s.place("4", [s.burger(1)]);
  await cancel(env, s, t6.orderId);
  unwrap(await s.closeTabOf(t6.tabId, s.bruno));
  await step();

  // Conta 7 (mesa 4): fica aberta no fim do dia, com R$ 10,00 pagos de R$ 19,80.
  const t7 = await s.served("4", [s.juice(2)]);
  unwrap(await s.pay(t7.tabId, "PIX", "10.00", null, s.bruno));
  await step();

  const s2Expected = (await expectedFromRows(s2))!;
  unwrap(await s.closeSession(s2, s2Expected.toFixed(2), { by: s.bruno }));

  return {
    env,
    s,
    s1,
    s2,
    s1Expected,
    s1Counted,
    s2Expected,
    parts,
    blocked,
    tabs: [t1, t2, t3, t4, t5, t6].map((t) => t.tabId),
    openTab: t7.tabId,
  };
}

describe("o dinheiro sempre bate: um dia inteiro do caixa (validação, item 2)", () => {
  let day: Day;
  // O banco é zerado antes de cada teste (setup.ts): cada um refaz o dia.
  beforeEach(async () => {
    day = await fullDay();
  });

  it("dividir por 3 dá partes que somam a conta; o pago a mais segura o fechamento", () => {
    expect(day.parts.map((p) => p.toFixed(2))).toEqual(["26.78", "26.76", "26.76"]);
    expect(code(day.blocked)).toBe("REMAINING_NOT_ZERO");
  });

  it("cada conta fechada: linhas → pedidos → subtotal → taxa → total = pagamentos que valem", async () => {
    const { env, s, tabs } = day;
    const expected = [
      // subtotal, taxa, total
      ["73.00", "7.30", "80.30"],
      ["30.00", "0.00", "30.00"],
      ["34.00", "3.40", "37.40"],
      ["9.00", "0.90", "9.90"],
      ["90.00", "9.00", "99.00"],
      ["0.00", "0.00", "0.00"],
    ];
    for (const [i, tabId] of tabs.entries()) {
      const row = (
        await db().query(
          "select status, subtotal::text, service_charge::text, total::text from table_tabs where id = $1",
          [tabId],
        )
      ).rows[0];
      expect([row.status, row.subtotal, row.service_charge, row.total], `conta ${i + 1}`).toEqual([
        "CLOSED",
        ...expected[i]!,
      ]);
      // Pedido = Σ quantidade × preço da linha; preço da linha = produto + Σ adicional × vezes.
      const lines = await db().query(
        `select o.total::text as order_total,
                (select sum(l.quantity * l.unit_price) from order_lines l where l.order_id = o.id)::text as lines,
                (select bool_and(l.unit_price = r.sale_price + coalesce((
                    select sum(a.times * a.unit_price) from order_line_addons a where a.order_line_id = l.id), 0))
                   from order_lines l join recipes r on r.id = l.recipe_id where l.order_id = o.id) as priced
           from orders o where o.tab_id = $1`,
        [tabId],
      );
      for (const o of lines.rows) {
        expect(o.order_total, `conta ${i + 1}: pedido = linhas`).toBe(o.lines);
        expect(o.priced, `conta ${i + 1}: preço da linha`).toBe(true);
      }
      const subtotal = await sumText(
        "select sum(total)::text as v from orders where tab_id = $1 and status <> 'CANCELLED'",
        [tabId],
      );
      expect(money(subtotal), `conta ${i + 1}: subtotal = pedidos`).toBe(expected[i]![0]);
      const paid = await sumText(
        `select sum(amount)::text as v from tab_payments p where tab_id = $1
           and not exists (select 1 from tab_payment_removals r where r.payment_id = p.id)`,
        [tabId],
      );
      expect(money(paid), `conta ${i + 1}: pago = total`).toBe(expected[i]![2]);
      // A tela da conta fechada diz o mesmo que o banco.
      const view = unwrap(await getTab(env.deps, s.m, tabId));
      expect([view.subtotal, view.serviceCharge, view.total, view.paid, view.remaining].map(money)).toEqual([
        ...expected[i]!,
        expected[i]![2],
        "0.00",
      ]);
    }
  });

  it("Contas fechadas: Σ das formas = total das contas = Σ dos pagamentos das contas fechadas", async () => {
    const { env, s } = day;
    const r = unwrap(await listTabs(env.deps, s.m, { from: DAY, to: DAY }));
    expect(r.tabs).toHaveLength(6);
    expect(money(r.summary.total)).toBe("256.60");
    expect(money(r.summary.serviceCharge)).toBe("20.60");
    expect(money(total(r.summary.byMethod))).toBe(money(r.summary.total));
    expect(money(total(r.tabs.map((t) => ({ amount: t.total }))))).toBe(money(r.summary.total));
    const byMethod = new Map(r.summary.byMethod.map((x) => [x.method, money(x.amount)]));
    expect(PAYMENT_METHODS.map((m) => [m, byMethod.get(m) ?? "0.00"])).toEqual(
      await activeByMethod(s.m.restaurantId, true),
    );
    expect(r.summary.byMethod.map((x) => [x.method, money(x.amount)])).toEqual([
      ["CASH", "64.18"],
      ["PIX", "36.66"],
      ["DEBIT_CARD", "30.00"],
      ["CREDIT_CARD", "125.76"],
    ]);
  });

  it("cada turno: esperado do relatório = esperado refeito das linhas; diferença = contado − esperado", async () => {
    const { env, s, s1, s2, s1Expected, s1Counted, s2Expected } = day;
    const r1 = unwrap(await getCashSessionReport(env.deps, s.m, s1));
    const r2 = unwrap(await getCashSessionReport(env.deps, s.m, s2));
    // 150,00 + 26,78 + 47,30 − 47,30 + 37,40 + 50,00 + 20,00 − 100,00
    expect(money(s1Expected)).toBe("184.18");
    expect(
      [r1.expected, r1.counted, r1.difference, r1.result].map((v) => (typeof v === "string" ? v : money(v))),
    ).toEqual(["184.18", money(s1Counted), "-0.50", "SHORT"]);
    // Turno 2 começa com 183,68 e devolve os R$ 50,00 do turno 1.
    expect(money(s2Expected)).toBe("133.68");
    expect(
      [r2.expected, r2.difference, r2.result].map((v) => (typeof v === "string" ? v : money(v))),
    ).toEqual(["133.68", "0.00", "BALANCED"]);
    expect(r2.removedFromOtherSessions.map((x) => [x.method, money(x.amount)])).toEqual([["CASH", "50.00"]]);
    // Passo a passo fecha no esperado.
    for (const r of [r1, r2]) {
      const st = r.steps!;
      const sum = st
        .filter((x) => x.key !== "EXPECTED")
        .reduce((a, x) => (x.sign === "-" ? a.minus(x.amount) : a.plus(x.amount)), d(0));
      expect(money(sum)).toBe(money(st.at(-1)!.amount));
      expect(money(st.at(-1)!.amount)).toBe(money(r.expected));
    }
  });

  it("Vendas: recebido dos turnos − tirado de outro turno = Σ dos pagamentos que valem, forma por forma", async () => {
    const { env, s } = day;
    const r = unwrap(await salesReport(env.deps, s.m, { from: DAY, to: DAY }));
    const removed = new Map(r.removedFromOtherSessions.map((x) => [x.method, x.amount]));
    expect(r.byMethod.map((x) => [x.method, money(x.amount.minus(removed.get(x.method) ?? 0))])).toEqual(
      await activeByMethod(s.m.restaurantId, false),
    );
    // Contas fechadas (256,60) + o pago da conta que ficou aberta (10,00).
    const closed = unwrap(await listTabs(env.deps, s.m, { from: DAY, to: DAY })).summary.total;
    expect(money(r.received.minus(total(r.removedFromOtherSessions)))).toBe(money(closed.plus("10.00")));
  });

  it("Vendas: produtos = subtotais das contas fechadas + pedidos da conta aberta; taxa = a das contas fechadas", async () => {
    const { env, s, s1, s2 } = day;
    const r = unwrap(await salesReport(env.deps, s.m, { from: DAY, to: DAY }));
    const closed = unwrap(await listTabs(env.deps, s.m, { from: DAY, to: DAY }));
    const subtotals = total(closed.tabs.map((t) => ({ amount: t.subtotal })));
    expect(money(subtotals)).toBe("236.00");
    // Conta aberta: 2 Sucos (R$ 18,00).
    expect(money(r.productsTotal)).toBe(money(subtotals.plus("18.00")));
    expect(money(r.productsTotal)).toBe(money(total(r.products.map((p) => ({ amount: p.amount })))));
    expect(money(r.serviceCharge)).toBe(money(closed.summary.serviceCharge));
    // A taxa congelada de cada turno soma a das contas fechadas (nenhuma conta reaberta entre turnos).
    const r1 = unwrap(await getCashSessionReport(env.deps, s.m, s1));
    const r2 = unwrap(await getCashSessionReport(env.deps, s.m, s2));
    expect(money(r1.serviceCharge.plus(r2.serviceCharge))).toBe(money(r.serviceCharge));
    expect(r.differenceTotal.toFixed(2)).toBe("-0.50");
    // Adicionais: 2 linhas com 1 queijo + 1 linha com 2 = 4 vezes, R$ 8,00 (já dentro do X-Burger).
    expect(r.addons.map((a) => [a.times, money(a.amount)])).toEqual([[4, "8.00"]]);
  });

  it("a planilha de vendas traz os mesmos totais da tela", async () => {
    const { env, s } = day;
    const r = unwrap(await salesReport(env.deps, s.m, { from: DAY, to: DAY }));
    const rows = salesCsvRows(r, DAY, DAY);
    const find = (label: string) => rows.find((row) => row[0] === label)!;
    expect(money(find("Total recebido")[1] as Decimal)).toBe(money(r.received));
    expect(money(find("Taxa de serviço")[1] as Decimal)).toBe(money(r.serviceCharge));
    expect(money(find("Total dos produtos")[2] as Decimal)).toBe(money(r.productsTotal));
  });
});

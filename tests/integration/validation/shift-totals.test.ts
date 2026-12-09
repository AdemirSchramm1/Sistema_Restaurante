import { describe, expect, it } from "vitest";
import { testEnv } from "../harness";
import { tableWithQr, unwrap } from "../ordering/fixtures";
import { billingScenario } from "../billing/fixtures";
import { booksMismatches } from "../cash/money-checks";
import { db } from "../comandas/fixtures";
import { cardModeScenario } from "./fixtures";
import { createCards } from "../../../src/application/ordering/tab-cards";
import { placeStaffOrder } from "../../../src/application/ordering/staff-orders";
import { closeTab, getTab, listTabs } from "../../../src/application/billing/tabs";
import { addPayment } from "../../../src/application/billing/payments";
import { getCashSessionReport } from "../../../src/application/cash/reports";
import { salesReport } from "../../../src/application/cash/sales";
import type { PaymentMethod } from "../../../src/domain/billing/payment";
import { d } from "../../../src/domain/shared/decimal";

/**
 * Validação B7.5 da comanda (docs/validacao/021-comanda-main-3eec604.md): o turno do caixa bate com
 * as contas fechadas e com os pagamentos, por forma de pagamento, no modo mesa (o mesmo de antes da
 * comanda) e no modo Comanda, com pagamentos divididos e troco.
 */

/** Dia local do relógio dos testes (31/10/2026, 9h em São Paulo). */
const DAY = "2026-10-31";
const METHODS: PaymentMethod[] = ["CASH", "PIX", "DEBIT_CARD", "CREDIT_CARD", "OTHER"];

type Ctx = Awaited<ReturnType<typeof billingScenario>>;

/** Os livros do restaurante inteiro: conta, turno e Vendas batem entre si. */
const books = (env: ReturnType<typeof testEnv>, b: Ctx) =>
  booksMismatches({
    restaurantId: b.m.restaurantId,
    closedTabs: async () => unwrap(await listTabs(env.deps, b.m, { from: DAY, to: DAY })),
    sales: async () => unwrap(await salesReport(env.deps, b.m, { from: DAY, to: DAY })),
    sessionReport: async (id) => unwrap(await getCashSessionReport(env.deps, b.m, id)),
  });

/** Recebido por forma no relatório do turno, só as formas com valor. */
const byMethod = (rows: { method: PaymentMethod; amount: { toFixed(n: number): string } }[]) =>
  Object.fromEntries(
    rows.filter((r) => r.amount.toFixed(2) !== "0.00").map((r) => [r.method, r.amount.toFixed(2)]),
  );

/** O mesmo, somado direto de `tab_payments` (sem os pagamentos tirados). */
async function paymentsByMethod(restaurantId: string) {
  const r = await db().query<{ method: string; s: string }>(
    `select p.method, sum(p.amount)::numeric(12,2)::text as s from tab_payments p
      where p.restaurant_id = $1 and not exists (select 1 from tab_payment_removals x where x.payment_id = p.id)
      group by p.method`,
    [restaurantId],
  );
  return Object.fromEntries(r.rows.map((x) => [x.method, x.s]));
}

describe("totais do turno por forma de pagamento (validação B7.5)", () => {
  it("modo mesa: 10 mesas pagas em duas formas; recebido R$ 286,00, taxa R$ 26,00, R$ 57,20 por forma", async () => {
    const env = testEnv();
    const b = await billingScenario(env);
    for (let i = 1; i <= 10; i++) {
      const lines = i % 2 ? [b.s.burger()] : [b.s.juice(), b.s.juice()];
      const o = await b.placeAt(`T${i}`, lines);
      await b.deliver(o.orderId);
      env.clock.advance(60_000);
      const half = unwrap(await getTab(env.deps, b.cashier, o.tabId))
        .remaining.div(2)
        .toDecimalPlaces(2);
      const first = METHODS[i % 5]!;
      const second = METHODS[(i * 3) % 5]!;
      const pay = (method: PaymentMethod, amount: ReturnType<typeof d>, received: string) =>
        addPayment(env.deps, b.cashier, {
          tabId: o.tabId,
          method,
          amount,
          received: method === "CASH" ? d(received) : null,
          clientRequestId: crypto.randomUUID(),
        });
      unwrap(await pay(first, half, "100"));
      unwrap(await pay(second, unwrap(await getTab(env.deps, b.cashier, o.tabId)).remaining, "200"));
      const { version } = unwrap(await getTab(env.deps, b.cashier, o.tabId));
      env.clock.advance(60_000);
      unwrap(await closeTab(env.deps, b.cashier, { tabId: o.tabId, version }));
    }

    const report = unwrap(await getCashSessionReport(env.deps, b.m, b.cashSessionId));
    expect(report.received.toFixed(2)).toBe("286.00");
    expect(report.serviceCharge.toFixed(2)).toBe("26.00");
    const perMethod = Object.fromEntries(METHODS.map((m) => [m, "57.20"]));
    expect(byMethod(report.receivedByMethod)).toEqual(perMethod);
    expect(await paymentsByMethod(b.m.restaurantId)).toEqual(perMethod);
    const sales = unwrap(await salesReport(env.deps, b.m, { from: DAY, to: DAY }));
    expect(sales.received.toFixed(2)).toBe("286.00");
    expect(sales.serviceCharge.toFixed(2)).toBe("26.00");
    expect(byMethod(sales.byMethod)).toEqual(perMethod);
    expect(await books(env, b)).toEqual([]);
  }, 120_000);

  it("modo Comanda: 10 comandas de duas mesas, três formas cada, com troco; turno = soma das contas fechadas", async () => {
    const env = testEnv();
    const t = await cardModeScenario(env);
    unwrap(await createCards(env.deps, t.m, { from: 48, to: 54 }));
    const seven = await tableWithQr(env, t.m, "7");
    const tables = [t.s.table.tableId, seven.tableId];
    const orders: string[] = [];
    for (let n = 45; n <= 54; n++)
      for (let k = 0; k < 1 + (n % 3); k++) {
        const r = unwrap(
          await placeStaffOrder(env.deps, t.waiter, {
            ...t.input(n, [(n + k) % 2 ? t.burger() : t.juice()], tables[(n + k) % 2]!),
          }),
        );
        orders.push(r.orderId);
        env.clock.advance(30_000);
      }
    for (const id of orders) await t.deliver(id);

    const tabs = (
      await db().query<{ id: string }>(
        `select t.id from table_tabs t join tab_cards c on c.id = t.card_id
          where t.restaurant_id = $1 and t.status = 'OPEN' order by c.number`,
        [t.m.restaurantId],
      )
    ).rows;
    expect(tabs).toHaveLength(10);
    for (const [i, tab] of tabs.entries()) {
      const methods = [METHODS[i % 5]!, METHODS[(i + 2) % 5]!, METHODS[(i + 4) % 5]!];
      const { remaining } = unwrap(await getTab(env.deps, t.cashier, tab.id));
      const parts = [remaining.mul(0.3).toDecimalPlaces(2), remaining.mul(0.25).toDecimalPlaces(2)];
      for (const [j, amount] of [...parts, null].entries()) {
        const value = amount ?? unwrap(await getTab(env.deps, t.cashier, tab.id)).remaining;
        unwrap(
          await addPayment(env.deps, t.cashier, {
            tabId: tab.id,
            method: methods[j]!,
            amount: value,
            received: methods[j] === "CASH" ? d("500") : null,
            clientRequestId: crypto.randomUUID(),
          }),
        );
      }
      const { version } = unwrap(await getTab(env.deps, t.cashier, tab.id));
      env.clock.advance(60_000);
      unwrap(await closeTab(env.deps, t.cashier, { tabId: tab.id, version }));
    }

    const closed = unwrap(await listTabs(env.deps, t.m, { from: DAY, to: DAY }));
    const report = unwrap(await getCashSessionReport(env.deps, t.m, t.cashSessionId));
    const sum = (
      await db().query<{ total: string; n: number }>(
        `select sum(total)::text as total, count(*)::int as n from table_tabs
          where restaurant_id = $1 and status = 'CLOSED' and card_id is not null`,
        [t.m.restaurantId],
      )
    ).rows[0]!;
    expect(sum.n).toBe(10);
    expect(closed.tabs).toHaveLength(10);
    expect(report.received.toFixed(2)).toBe(d(sum.total).toFixed(2));
    expect(closed.summary.total.toFixed(2)).toBe(d(sum.total).toFixed(2));
    expect(byMethod(report.receivedByMethod)).toEqual(await paymentsByMethod(t.m.restaurantId));
    expect(await books(env, t)).toEqual([]);
  }, 120_000);
});

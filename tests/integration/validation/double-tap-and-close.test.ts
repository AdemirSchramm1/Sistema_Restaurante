import { describe, expect, it } from "vitest";
import { testEnv } from "../harness";
import { unwrap } from "../ordering/fixtures";
import { db } from "../comandas/fixtures";
import { cardModeScenario, sleep, tally } from "./fixtures";
import { placeStaffOrder } from "../../../src/application/ordering/staff-orders";
import { closeTab, getTab } from "../../../src/application/billing/tabs";
import { addPayment } from "../../../src/application/billing/payments";
import { d } from "../../../src/domain/shared/decimal";

/**
 * Validação B4.3 da comanda (docs/validacao/021-comanda-main-3eec604.md): o garçom toca duas vezes em
 * Enviar, e o caixa fecha a conta da comanda no mesmo instante em que chega mais um pedido dela.
 */

const RUNS = 20;

describe("toque duplo e pedido no instante do fechamento (validação B4.3)", () => {
  it(`${RUNS} corridas: o toque duplo grava um pedido; nenhum pedido cai em conta fechada`, async () => {
    const env = testEnv();
    const seen = tally();
    const problems: string[] = [];
    for (let i = 0; i < RUNS; i++) {
      const t = await cardModeScenario(env);

      // Toque duplo: o mesmo envio (mesmo id) duas vezes ao mesmo tempo.
      const same = t.input(46, [t.juice()]);
      const [a, b] = await Promise.all([
        placeStaffOrder(env.deps, t.waiter, same),
        placeStaffOrder(env.deps, t.waiter, same),
      ]);
      const on46 = (
        await db().query("select count(*)::int as n from orders where card_id = $1", [t.cardId(46)])
      ).rows[0].n;
      if (!a.ok || !b.ok || a.value.orderId !== b.value.orderId || on46 !== 1)
        problems.push(`${i}: toque duplo ${JSON.stringify([a, b])}, ${on46} pedidos`);

      // Conta da 045 paga e com tudo entregue; o caixa fecha enquanto o garçom manda mais um suco.
      const first = await t.staff(45, [t.juice()]);
      await t.deliver(first.orderId);
      const tabId = (await t.cardTab(45))!;
      const { remaining } = unwrap(await getTab(env.deps, t.cashier, tabId));
      unwrap(
        await addPayment(env.deps, t.cashier, {
          tabId,
          method: "PIX",
          amount: remaining,
          received: null,
          clientRequestId: crypto.randomUUID(),
        }),
      );
      const { version } = unwrap(await getTab(env.deps, t.cashier, tabId));
      const [closed, placed] = await Promise.all([
        sleep(Math.random() * 20).then(() => closeTab(env.deps, t.cashier, { tabId, version })),
        sleep(Math.random() * 8).then(() =>
          placeStaffOrder(env.deps, t.waiter, { ...t.input(45, [t.juice()]), tabIdSeen: tabId }),
        ),
      ]);
      const p = unwrap(placed);
      const where = (
        await db().query(
          "select t.id, t.status from orders o join table_tabs t on t.id = o.tab_id where o.id = $1",
          [p.orderId],
        )
      ).rows[0] as { id: string; status: string };
      seen.add(`fechar=${closed.ok ? "OK" : closed.error.code} · conta nova=${p.previousTabClosed}`);
      if (where.status !== "OPEN") problems.push(`${i}: pedido em conta ${where.status}`);
      if (closed.ok && (where.id === tabId || !p.previousTabClosed))
        problems.push(`${i}: a conta fechou, mas o pedido ficou nela ou sem o aviso de conta nova`);
      if (!closed.ok && (closed.error.code !== "STALE_RECORD" || where.id !== tabId || p.previousTabClosed))
        problems.push(`${i}: o fechamento perdeu (${closed.error.code}), mas o pedido saiu da conta`);
      if (!closed.ok) {
        // A conta continua aberta com os dois pedidos; o que falta pagar é o suco novo.
        const tab = unwrap(await getTab(env.deps, t.cashier, tabId));
        if (tab.orders.length !== 2 || !tab.remaining.gt(d(0)))
          problems.push(
            `${i}: conta depois da corrida: ${tab.orders.length} pedidos, falta ${tab.remaining}`,
          );
      }
    }
    expect(problems, `desfechos: ${seen}`).toEqual([]);
  }, 300_000);
});

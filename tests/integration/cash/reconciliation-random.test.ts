import type { PoolClient } from "pg";
import { describe, it, expect } from "vitest";
import { ownerTestDb, testEnv } from "../harness";
import { tableWithQr, scan, unwrap } from "../ordering/fixtures";
import { cashScenario } from "./fixtures";
import { booksMismatches, version } from "./money-checks";
import { cancelOrder } from "../../../src/application/ordering/kitchen";
import { getTab, listTabs, reopenTab, setServiceWaived } from "../../../src/application/billing/tabs";
import { getCashSessionReport } from "../../../src/application/cash/reports";
import { salesReport } from "../../../src/application/cash/sales";
import { splitEvenly } from "../../../src/domain/billing/split";
import { PAYMENT_METHODS } from "../../../src/domain/billing/payment";
import { d, Decimal } from "../../../src/domain/shared/decimal";

/**
 * Item 2 da lista de validação (2026-11-29), em modo "caixa maluco": um dia de operações sorteadas
 * (pedido, entrega, cancelamento, pagamento parcial ou dividido, pagamento tirado, taxa tirada e
 * posta de volta, conta fechada e reaberta, sangria, reforço, troca de turno) e, a cada 10 operações,
 * os livros conferidos contra as linhas do banco. As sementes são fixas: a mesma semente faz sempre
 * o mesmo dia, então uma falha se repete. Por isso toda consulta de onde o sorteio escolhe tem
 * `order by`: sem ele, a ordem das linhas muda com o plano e com o que outros testes gravam.
 */

const DAY = "2026-10-31";
const db = () => ownerTestDb().$client;

/** Sorteio com semente (mulberry32). */
function random(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (n: number) => Math.floor(next() * n);
  const pick = <T>(xs: readonly T[]): T => xs[int(xs.length)]!;
  return { next, int, pick };
}

/** Respostas de recusa que o caixa vê no dia a dia; qualquer outra é defeito. */
const EXPECTED_REFUSALS = new Set([
  "REMAINING_NOT_ZERO",
  "PENDING_ORDERS",
  "PAYMENT_EXCEEDS_REMAINING",
  "WITHDRAWAL_EXCEEDS_EXPECTED",
  "EXPECTED_WOULD_BE_NEGATIVE",
  "CASH_SESSION_REQUIRED",
]);

/**
 * `planner: "index"` lê as linhas do sorteio com o planejador proibido de varrer a tabela inteira:
 * outra ordem física das linhas, como a que o banco da CI devolve quando outros testes gravam ao mesmo
 * tempo. O dia sorteado não pode depender disso.
 */
async function simulate(seed: number, steps: number, planner: "real" | "index" = "real") {
  const client = await db().connect();
  try {
    if (planner === "index") await client.query("set enable_seqscan = off");
    return await simulateWith(client, seed, steps);
  } finally {
    await client.query("reset enable_seqscan");
    client.release();
  }
}

async function simulateWith(client: PoolClient, seed: number, steps: number) {
  const env = testEnv();
  const s = await cashScenario(env);
  const r = random(seed);
  await client.query("update restaurants set service_charge_rate = $2 where id = $1", [
    s.m.restaurantId,
    r.pick(["10", "12.5", "13"]),
  ]);
  for (const name of ["7", "9"]) {
    const t = await tableWithQr(env, s.m, name);
    s.tables.set(name, { ...t, cookie: await scan(env, t.token) });
  }
  const tableNames = [...s.tables.keys()];
  const people = [s.ana, s.bruno];
  let cashier = s.ana;
  let sessionId: string | null = await s.openSession("100.00", cashier);
  const log: string[] = [];
  const check = <T extends { ok: boolean; error?: { code: string } }>(what: string, res: T): T => {
    log.push(`${what} → ${res.ok ? "ok" : res.error!.code}`);
    if (!res.ok && !EXPECTED_REFUSALS.has(res.error!.code))
      throw new Error(`semente ${seed}: ${what} recusado com ${res.error!.code}\n${log.join("\n")}`);
    return res;
  };

  const openTabs = async () =>
    (
      await client.query(
        "select id, table_id from table_tabs where restaurant_id = $1 and status = 'OPEN' order by opened_at, id",
        [s.m.restaurantId],
      )
    ).rows as { id: string; table_id: string }[];
  const amountUpTo = (max: Decimal) => {
    // Às vezes tudo, às vezes metade, às vezes um valor quebrado.
    const choice = r.int(3);
    if (choice === 0) return max;
    if (choice === 1) return max.dividedBy(2).toDecimalPlaces(2, Decimal.ROUND_DOWN);
    return d(r.int(Math.max(1, max.times(100).toNumber())) + 1).dividedBy(100);
  };

  const problems: string[] = [];
  for (let i = 0; i < steps; i++) {
    env.clock.advance(60_000 + r.int(120_000));
    const op = r.int(100);
    const tabs = await openTabs();
    const tab = tabs.length ? r.pick(tabs) : null;

    if (op < 22) {
      // Pedido numa mesa (celular novo, que a conta pode ter fechado).
      const name = r.pick(tableNames);
      await s.rescan(name);
      const lines = Array.from({ length: 1 + r.int(2) }, () =>
        r.next() < 0.6 ? s.burger(1 + r.int(3), r.int(3)) : s.juice(1 + r.int(3)),
      );
      const order = await s.place(name, lines);
      log.push(`pedido na mesa ${name}`);
      if (r.next() < 0.7) await s.deliver(order.orderId);
    } else if (op < 30) {
      // Cancela um pedido que ainda não saiu (pode já ter pagamento: fica pago a mais).
      const pending = (
        await client.query(
          "select id, status from orders where restaurant_id = $1 and status in ('RECEIVED', 'PREPARING', 'READY') order by number",
          [s.m.restaurantId],
        )
      ).rows as { id: string; status: string }[];
      if (!pending.length) continue;
      const o = r.pick(pending);
      check(
        "cancelar pedido",
        await cancelOrder(env.deps, s.m, {
          id: o.id,
          reason: "CUSTOMER_GAVE_UP",
          note: null,
          version: await version("orders", o.id),
          ingredientsUsed: o.status === "RECEIVED" ? undefined : r.next() < 0.5,
        }),
      );
    } else if (op < 35) {
      // Entrega o que estiver pendente.
      const pending = (
        await client.query(
          "select id from orders where restaurant_id = $1 and status = 'RECEIVED' order by number",
          [s.m.restaurantId],
        )
      ).rows as { id: string }[];
      for (const o of pending) await s.deliver(o.id);
      log.push(`entregar ${pending.length}`);
    } else if (op < 58 && tab) {
      // Pagamento: valor livre, parte de uma divisão ou o que falta.
      const view = unwrap(await getTab(env.deps, cashier, tab.id));
      if (!view.remaining.gt(0)) continue;
      const method = r.pick(PAYMENT_METHODS);
      let amount = amountUpTo(view.remaining);
      if (r.next() < 0.3) amount = unwrap(splitEvenly(view.remaining, 2 + r.int(4)))[0]!;
      if (!amount.gt(0)) amount = view.remaining;
      const received = method === "CASH" && r.next() < 0.5 ? amount.plus(r.int(50)) : null;
      check(
        `pagar ${method} ${amount.toFixed(2)}`,
        await s.pay(tab.id, method, amount.toFixed(2), received?.toFixed(2) ?? null, cashier),
      );
    } else if (op < 65 && tab) {
      // Tira um pagamento que vale (de qualquer turno).
      const view = unwrap(await getTab(env.deps, cashier, tab.id));
      const active = view.payments.filter((p) => !p.removedAt);
      if (!active.length) continue;
      check("tirar pagamento", await s.unpay(tab.id, r.pick(active).id, cashier));
    } else if (op < 70 && tab) {
      const view = unwrap(await getTab(env.deps, cashier, tab.id));
      if (view.serviceRate === null) continue;
      check(
        view.serviceWaived ? "pôr taxa" : "tirar taxa",
        await setServiceWaived(env.deps, cashier, {
          tabId: tab.id,
          waived: !view.serviceWaived,
          version: view.version,
        }),
      );
    } else if (op < 84 && tab) {
      // Fecha; se pago a mais, tira o pagamento maior e lança o que falta, como a tela pede.
      const view = unwrap(await getTab(env.deps, cashier, tab.id));
      if (view.remaining.lt(0)) {
        const biggest = view.payments
          .filter((p) => !p.removedAt)
          .sort((a, b) => b.amount.comparedTo(a.amount))[0]!;
        check("tirar o pago a mais", await s.unpay(tab.id, biggest.id, cashier));
      }
      const now = unwrap(await getTab(env.deps, cashier, tab.id));
      if (now.remaining.gt(0))
        check(
          `pagar o que falta ${now.remaining.toString()} (total ${now.total.toString()}, taxa ${now.serviceCharge.toString()})`,
          await s.pay(tab.id, r.pick(PAYMENT_METHODS), now.remaining.toFixed(2), null, cashier),
        );
      check("fechar conta", await s.closeTabOf(tab.id, cashier));
    } else if (op < 88) {
      // Gerente reabre uma conta fechada (se a mesa não abriu outra).
      const closed = (
        await client.query(
          `select t.id from table_tabs t where t.restaurant_id = $1 and t.status = 'CLOSED'
              and not exists (select 1 from table_tabs o where o.table_id = t.table_id and o.status = 'OPEN')
            order by t.closed_at, t.id`,
          [s.m.restaurantId],
        )
      ).rows as { id: string }[];
      if (!closed.length) continue;
      const t = r.pick(closed);
      check(
        "reabrir conta",
        await reopenTab(env.deps, s.m, {
          tabId: t.id,
          reason: "Conferir",
          version: await version("table_tabs", t.id),
        }),
      );
    } else if (op < 93 && sessionId) {
      if (r.next() < 0.5)
        check("sangria", await s.withdraw(d(1 + r.int(80)).toFixed(2), "SAFE", null, cashier));
      else check("reforço", await s.supply(d(1 + r.int(40)).toFixed(2), null, cashier));
    } else if (sessionId) {
      // Troca de turno: conta (às vezes com diferença), fecha e o outro caixa abre.
      const report = unwrap(await getCashSessionReport(env.deps, s.m, sessionId));
      const counted = report.expected!.isNegative()
        ? d(0)
        : report.expected!.minus(r.pick(["0", "0", "0.50", "-1.00"]));
      const safeCounted = counted.isNegative() ? d(0) : counted;
      const note = safeCounted.equals(report.expected!) ? undefined : "Diferença na contagem";
      check("fechar turno", await s.closeSession(sessionId, safeCounted.toFixed(2), { note, by: cashier }));
      cashier = people.find((p) => p !== cashier)!;
      sessionId = await s.openSession(safeCounted.toFixed(2), cashier);
      log.push("novo turno");
    }

    if (i % 10 === 9 || i === steps - 1) {
      const found = await booksMismatches({
        restaurantId: s.m.restaurantId,
        closedTabs: async () => unwrap(await listTabs(env.deps, s.m, { from: DAY, to: DAY })),
        sales: async () => unwrap(await salesReport(env.deps, s.m, { from: DAY, to: DAY })),
        sessionReport: async (id) => unwrap(await getCashSessionReport(env.deps, s.m, id)),
      });
      if (found.length) {
        problems.push(`semente ${seed}, operação ${i + 1}:`, ...found, "--- operações:", ...log);
        break;
      }
    }
  }
  return { problems, log };
}

describe("o dinheiro sempre bate com operações sorteadas (validação, item 2)", () => {
  // Duas operações por minuto (no máximo três) ficam dentro do mesmo dia do restaurante.
  it.each([1, 2, 3, 4])(
    "semente %i: 120 operações, livros conferidos a cada 10",
    async (seed) => {
      const { problems, log } = await simulate(seed, 120);
      expect(problems).toEqual([]);
      // O dia teve de tudo um pouco.
      for (const what of ["pagar", "tirar pagamento", "fechar conta", "cancelar pedido"])
        expect(
          log.some((l) => l.startsWith(what)),
          what,
        ).toBe(true);
    },
    120_000,
  );

  // Na CI (PR #97) a semente 4 fez outro dia, sem nenhum cancelamento: o sorteio escolhia entre linhas
  // que o banco devolvia sem ordem definida.
  it("a mesma semente faz o mesmo dia, em qualquer ordem física das linhas", async () => {
    const real = await simulate(4, 120);
    const index = await simulate(4, 120, "index");
    expect(index.log).toEqual(real.log);
  }, 120_000);
});

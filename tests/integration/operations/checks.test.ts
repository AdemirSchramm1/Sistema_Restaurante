import { describe, it, expect } from "vitest";
import { ownerTestDb, testEnv, type TestEnv } from "../harness";
import { unwrap } from "../ordering/fixtures";
import { billingScenario } from "../billing/fixtures";
import { addPayment } from "../../../src/application/billing/payments";
import { registerPurchase } from "../../../src/application/inventory/movements";
import { d } from "../../../src/domain/shared/decimal";
import { compareTotals, runChecks } from "../../../scripts/operacao/checks";

/**
 * Checagens do simulado de restauração (docs/sistema/07-operacao.md, seção 4): contagem de pedidos,
 * contas, pagamentos e livro do estoque até um corte, e o saldo projetado conferido com o livro.
 */

const db = () => ownerTestDb().$client;

/** Mesa 12 com 1 kg de queijo comprado, X-Burger (R$ 34,00 com o queijo extra) e Suco (R$ 9,00) em preparo (baixa no estoque) e R$ 20,00 em Pix. */
async function restaurantWithDay(env: TestEnv) {
  const b = await billingScenario(env);
  unwrap(
    await registerPurchase(env.deps, b.m, {
      itemId: b.s.queijo,
      quantity: d("1"),
      unit: "kg",
      totalPaid: d("50.00"),
      occurredAt: env.clock.now(),
      notes: null,
      idempotencyKey: null,
    }),
  );
  env.clock.advance(60_000);
  const order = await b.s.place([b.s.burger(1), b.s.juice(1)]);
  env.clock.advance(60_000);
  await b.advance(order.orderId, "PREPARING");
  env.clock.advance(60_000);
  unwrap(
    await addPayment(env.deps, b.cashier, {
      tabId: await b.tabId(),
      method: "PIX",
      amount: d("20.00"),
      received: null,
      clientRequestId: crypto.randomUUID(),
    }),
  );
  env.clock.advance(60_000);
  return b;
}

const valueOf = (rows: { restaurantId: string; check: string; value: string }[], id: string, check: string) =>
  rows.find((r) => r.restaurantId === id && r.check === check)?.value;

describe("checagens do simulado de restauração", () => {
  it("conta pedidos, contas, pagamentos e o livro do estoque de cada restaurante até o corte", async () => {
    const env = testEnv();
    const b = await restaurantWithDay(env);
    const id = b.m.restaurantId;

    const { totals, integrity } = await runChecks(db(), env.clock.now());

    expect(valueOf(totals, id, "pedidos")).toBe("1");
    expect(valueOf(totals, id, "pedidos_valor")).toBe("43.00");
    expect(valueOf(totals, id, "contas")).toBe("1");
    expect(valueOf(totals, id, "pagamentos")).toBe("1");
    expect(valueOf(totals, id, "pagamentos_valor")).toBe("20.00");
    // Compra do queijo + baixa do X-Burger (pão, carne, queijo e o adicional de queijo).
    const ledger = await db().query(
      "select count(*)::text as n, sum(quantity)::text as s from stock_movements where restaurant_id = $1",
      [id],
    );
    expect(Number.parseInt(ledger.rows[0].n, 10)).toBeGreaterThan(1);
    expect(valueOf(totals, id, "estoque_movimentos")).toBe(ledger.rows[0].n);
    expect(valueOf(totals, id, "estoque_soma")).toBe(ledger.rows[0].s);
    expect(valueOf(totals, id, "restaurante")).toBe("1");
    expect(integrity).toEqual([]);
  });

  it("o que entrou depois do corte não conta: o banco de agora, filtrado, bate com o do passado", async () => {
    const env = testEnv();
    const b = await restaurantWithDay(env);
    const cutoff = env.clock.now();
    const past = await runChecks(db(), cutoff);

    env.clock.advance(5 * 60_000);
    await b.s.place([b.s.juice(2)]);

    const now = await runChecks(db(), cutoff);
    expect(compareTotals(now.totals, past.totals)).toEqual([]);
    expect(valueOf((await runChecks(db(), env.clock.now())).totals, b.m.restaurantId, "pedidos")).toBe("2");
  });

  it("aponta a diferença quando falta no banco restaurado um registro de antes do corte", async () => {
    const env = testEnv();
    const b = await restaurantWithDay(env);
    const cutoff = env.clock.now();
    const restored = await runChecks(db(), cutoff);

    // Um pedido com data de antes do corte que a cópia não tem (como uma perda na restauração). O
    // pedido só muda de status: a data é mexida com os gatilhos desligados, só neste teste.
    const late = await b.s.place([b.s.juice(1)]);
    const owner = await db().connect();
    try {
      await owner.query("begin");
      await owner.query("alter table orders disable trigger user");
      await owner.query("update orders set created_at = $1 where id = $2", [
        new Date(cutoff.getTime() - 1000),
        late.orderId,
      ]);
      await owner.query("alter table orders enable trigger user");
      await owner.query("commit");
    } finally {
      owner.release();
    }

    const prod = await runChecks(db(), cutoff);
    expect(compareTotals(prod.totals, restored.totals)).toEqual([
      { restaurantId: b.m.restaurantId, check: "pedidos", production: "2", restored: "1" },
      { restaurantId: b.m.restaurantId, check: "pedidos_valor", production: "52.00", restored: "43.00" },
    ]);
  });

  it("aponta restaurante que só existe de um lado", () => {
    const a = [{ restaurantId: "r1", check: "pedidos", value: "3" }];
    expect(compareTotals(a, [])).toEqual([
      { restaurantId: "r1", check: "pedidos", production: "3", restored: null },
    ]);
    expect(compareTotals([], a)).toEqual([
      { restaurantId: "r1", check: "pedidos", production: null, restored: "3" },
    ]);
  });

  it("aponta item cujo saldo projetado não bate com a soma do livro", async () => {
    const env = testEnv();
    const b = await restaurantWithDay(env);
    await db().query("update stock_balances set quantity = quantity + 1 where item_id = $1", [b.s.queijo]);

    const { integrity } = await runChecks(db(), env.clock.now());
    expect(integrity).toHaveLength(1);
    expect(integrity[0]).toMatchObject({ restaurantId: b.m.restaurantId, itemId: b.s.queijo });
    expect(integrity[0]!.projected).not.toBe(integrity[0]!.ledger);
  });
});

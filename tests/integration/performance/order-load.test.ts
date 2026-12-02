import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { testEnv, type TestEnv } from "../harness";
import { billingScenario } from "../billing/fixtures";
import { unwrap } from "../ordering/fixtures";
import { countingEnv } from "./counting";
import { listKitchenOrders, listReadyOrders } from "../../../src/application/ordering/kitchen";

/**
 * Spec 020, SC-002 (medido na T019): depois do casco, o caminho mais longo do garçom e do caixa era a
 * leitura dos pedidos, com 4 consultas em série (pedidos, linhas, adicionais, retiradas). Linhas,
 * adicionais e retiradas vêm numa consulta só: a leitura fica em 2, qualquer que seja o pedido.
 */
describe("pedidos com linhas, adicionais e retiradas em 2 consultas (spec 020)", () => {
  let env: TestEnv;
  let counting: ReturnType<typeof countingEnv>;
  beforeEach(() => {
    env = testEnv();
    counting = countingEnv(env);
  });
  afterEach(async () => {
    await counting.close();
  });

  it("cozinha e garçom: begin, pedidos, linhas com o que mudou, commit", async () => {
    const b = await billingScenario(env);
    // X-Burger com + queijo e sem cebola, e suco: adicionais e retiradas nas linhas.
    const sent = await b.s.place([b.s.burger(2), b.s.juice()]);
    await b.advance(sent.orderId, "PREPARING");
    await b.advance(sent.orderId, "READY");

    counting.take();
    const kitchen = unwrap(await listKitchenOrders(counting.deps, b.chef));
    expect(counting.take()).toBe(4);
    const ready = unwrap(await listReadyOrders(counting.deps, b.waiter, { onlyMine: false }));
    expect(counting.take()).toBe(4);

    const burger = kitchen.orders.find((o) => o.id === sent.orderId)!.lines[0]!;
    expect(burger.changes).toEqual(["+ 2 Fatia de queijo", "SEM cebola"]);
    expect(ready[0]!.lines.map((l) => l.quantity)).toEqual([2, 1]);
  });
});

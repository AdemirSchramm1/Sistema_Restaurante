import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addMember, newRestaurant, testEnv, type TestEnv } from "../harness";
import { orderingScenario, unwrap } from "../ordering/fixtures";
import { countingEnv } from "./counting";
import { advanceOrderStatus, cancelOrder } from "../../../src/application/ordering/kitchen";

/**
 * Spec 020, FR-001 e SC-001: a baixa do estoque no "Começar preparo" e o estorno no cancelamento
 * depois do preparo não fazem uma ida ao banco por item. Antes: 7 consultas por item em série
 * (research.md, achado A1).
 */
describe("baixa e estorno do pedido em lote (spec 020, FR-001)", () => {
  let env: TestEnv;
  let counting: ReturnType<typeof countingEnv>;

  beforeEach(() => {
    env = testEnv();
    counting = countingEnv(env);
  });
  afterEach(async () => {
    await counting.close();
  });

  async function scenario() {
    const m = await newRestaurant(env, "TABLE");
    const s = await orderingScenario(env, m);
    const chef = await addMember(env, m, ["CHEF"], "Chef Ana");
    // Suco: 1 item (laranja). X-Burger e suco: pão, carne, queijo, cebola e laranja.
    const small = await s.place([s.juice()]);
    const large = await s.place([s.burger(), s.juice(2)]);
    return { chef, small: small.orderId, large: large.orderId };
  }

  it("começar o preparo de um pedido com 1 item e com 5 itens de estoque faz o mesmo número de consultas", async () => {
    const { chef, small, large } = await scenario();
    const start = async (id: string) => {
      counting.take();
      unwrap(await advanceOrderStatus(counting.deps, chef, { id, to: "PREPARING", version: 1 }));
      return counting.take();
    };

    const one = await start(small);
    const five = await start(large);

    expect(one).toBeGreaterThan(0);
    expect(five).toBe(one);
  });

  it("cancelar depois do preparo um pedido com 1 item e com 5 itens faz o mesmo número de consultas", async () => {
    const { chef, small, large } = await scenario();
    for (const id of [small, large])
      unwrap(await advanceOrderStatus(env.deps, chef, { id, to: "PREPARING", version: 1 }));
    const cancel = async (id: string) => {
      counting.take();
      unwrap(
        await cancelOrder(counting.deps, chef, {
          id,
          version: 2,
          reason: "OTHER",
          note: "teste",
          ingredientsUsed: true,
        }),
      );
      return counting.take();
    };

    const one = await cancel(small);
    const five = await cancel(large);

    expect(one).toBeGreaterThan(0);
    expect(five).toBe(one);
  });
});

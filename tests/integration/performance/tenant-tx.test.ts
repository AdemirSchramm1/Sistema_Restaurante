import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { newRestaurant, ownerTestDb, testEnv, type TestEnv } from "../harness";
import { countingEnv } from "./counting";
import { ok } from "../../../src/domain/shared/result";

/**
 * Spec 020, US2 cenário 3 (research.md, H5): a transação do restaurante manda `begin` e o
 * restaurante do RLS numa ida só. Antes: `begin`, `set_config`, a leitura e `commit` = 4 idas.
 */
describe("transação do restaurante com uma ida a menos (spec 020, FR-003)", () => {
  let env: TestEnv;
  let counting: ReturnType<typeof countingEnv>;

  beforeEach(() => {
    env = testEnv();
    counting = countingEnv(env);
  });
  afterEach(async () => {
    await counting.close();
  });

  it("uma leitura dentro da transação faz 3 idas (begin com o restaurante, leitura, commit)", async () => {
    const m = await newRestaurant(env);
    counting.take();
    const r = await counting.deps.tenant(m.restaurantId, async (repos) => ok(await repos.restaurants.get()));
    expect(r.ok && r.value?.id).toBe(m.restaurantId);
    expect(counting.take()).toBe(3);
  });

  it("erro no meio desfaz o que foi gravado e a conexão volta limpa para a próxima", async () => {
    const m = await newRestaurant(env);
    const audits = async () =>
      (
        await ownerTestDb().$client.query(
          "select count(*)::int as n from audit_log where entity = 'teste-020'",
        )
      ).rows[0].n as number;
    await expect(
      counting.deps.tenant(m.restaurantId, async (repos) => {
        await repos.audit.record({
          entity: "teste-020",
          entityId: null,
          action: "CREATE",
          changes: {},
          userId: m.userId,
          origin: m.origin,
        });
        throw new Error("falhou no meio");
      }),
    ).rejects.toThrow(/falhou no meio/);
    expect(await audits()).toBe(0);
    const again = await counting.deps.tenant(m.restaurantId, async (repos) =>
      ok(await repos.restaurants.get()),
    );
    expect(again.ok && again.value?.id).toBe(m.restaurantId);
  });

  it("id de restaurante que não é UUID é recusado antes de ir ao banco", async () => {
    await expect(counting.deps.tenant("x'); drop table orders; --", async () => ok(null))).rejects.toThrow();
  });
});

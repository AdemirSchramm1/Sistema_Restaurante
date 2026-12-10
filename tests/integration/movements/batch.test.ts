import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { newRestaurant, testEnv, type TestEnv } from "../harness";
import { countingEnv } from "../performance/counting";
import { ok } from "../../../src/domain/shared/result";

/**
 * Gravação em lote da baixa (spec 020, FR-001): lista vazia não vai ao banco (um `insert` sem linhas
 * é erro de SQL) e item que não existe no restaurante não é travado nem ganha saldo.
 */
describe("gravação do estoque em lote: listas vazias e item de fora", () => {
  let env: TestEnv;
  let counting: ReturnType<typeof countingEnv>;
  beforeEach(() => {
    env = testEnv();
    counting = countingEnv(env);
  });
  afterEach(async () => {
    await counting.close();
  });

  it("nada a gravar: só begin e commit", async () => {
    const m = await newRestaurant(env, "TABLE");
    counting.take();
    const r = await counting.deps.tenant(m.restaurantId, async (repos) => {
      const locked = await repos.movements.lockItems([]);
      await repos.movements.insertMany([]);
      await repos.movements.addToBalances(new Map(), env.clock.now());
      await repos.movements.lockStockUnits([], env.clock.now());
      await repos.audit.recordMany([]);
      return ok(locked.size);
    });
    expect(r).toEqual({ ok: true, value: 0 });
    expect(counting.take()).toBe(2);
  });

  it("item que não existe (ou é de outro restaurante) não volta travado", async () => {
    const m = await newRestaurant(env, "TABLE");
    const r = await env.deps.tenant(m.restaurantId, async (repos) =>
      ok((await repos.movements.lockItems([crypto.randomUUID()])).size),
    );
    expect(r).toEqual({ ok: true, value: 0 });
  });
});

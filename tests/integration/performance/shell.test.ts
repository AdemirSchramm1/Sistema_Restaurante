import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addMember, newRestaurant, testEnv, type TestEnv } from "../harness";
import { countingEnv } from "./counting";
import { getShellInfo } from "../../../src/application/shell";

/**
 * Spec 020, US2 cenário 1: o casco de toda tela (nome, Repor, saldo negativo e semanas de revisão)
 * sai de uma consulta só. Antes: 4 leituras em série, 7 idas com `begin`, `set_config` e `commit`.
 */
describe("casco numa consulta (spec 020, FR-003)", () => {
  let env: TestEnv;
  let counting: ReturnType<typeof countingEnv>;

  beforeEach(() => {
    env = testEnv();
    counting = countingEnv(env);
  });
  afterEach(async () => {
    await counting.close();
  });

  it("gerente: nome, Repor, saldo negativo e revisão em no máximo 4 idas (begin, restaurante, consulta, commit)", async () => {
    const m = await newRestaurant(env, "TABLE", "Cantina da Nona");
    counting.take();
    const r = await getShellInfo(counting.deps, m);
    expect(r).toMatchObject({
      ok: true,
      value: { restaurantName: "Cantina da Nona", pendingReviewWeeks: [] },
    });
    expect(counting.take()).toBeLessThanOrEqual(4);
  });

  it("garçom: só o nome, também numa consulta", async () => {
    const m = await newRestaurant(env, "TABLE", "Cantina da Nona");
    const waiter = await addMember(env, m, ["WAITER"], "Garçom");
    counting.take();
    const r = await getShellInfo(counting.deps, waiter);
    expect(r).toMatchObject({ ok: true, value: { restaurantName: "Cantina da Nona", reorderCount: null } });
    expect(counting.take()).toBeLessThanOrEqual(4);
  });
});

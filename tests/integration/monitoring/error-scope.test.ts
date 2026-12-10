import { describe, expect, it } from "vitest";
import { newRestaurant, testEnv } from "../harness";
import { orderingScenario, tablet } from "../ordering/fixtures";
import { errorRestaurant } from "../../../src/application/monitoring/error-scope";

/** Restaurante do erro (spec 027, US1.2): pela sessão da equipe, pelo tablet ou pelo celular. */
describe("restaurante do erro", () => {
  it("pela sessão do usuário da equipe", async () => {
    const env = testEnv();
    const m = await newRestaurant(env, "TABLE");
    expect(
      await errorRestaurant(env.deps, { userId: m.userId, menuCookies: { qr: null, tablet: null } }),
    ).toBe(m.restaurantId);
  });

  it("pelo cookie do celular e pelo do tablet", async () => {
    const env = testEnv();
    const m = await newRestaurant(env, "TABLE");
    const s = await orderingScenario(env, m);
    expect(
      await errorRestaurant(env.deps, { userId: null, menuCookies: { qr: s.cookie, tablet: null } }),
    ).toBe(m.restaurantId);
    const t = await tablet(env, m, s.table.tableId);
    expect(await errorRestaurant(env.deps, { userId: null, menuCookies: { qr: null, tablet: t } })).toBe(
      m.restaurantId,
    );
  });

  it("sem sessão nem cookie válido, ou usuário sem restaurante: desconhecido", async () => {
    const env = testEnv();
    expect(
      await errorRestaurant(env.deps, { userId: null, menuCookies: { qr: "falso", tablet: null } }),
    ).toBeNull();
    expect(
      await errorRestaurant(env.deps, {
        userId: crypto.randomUUID(),
        menuCookies: { qr: null, tablet: null },
      }),
    ).toBeNull();
  });
});

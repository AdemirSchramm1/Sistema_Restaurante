import { describe, expect, it } from "vitest";
import { newRestaurant, testEnv, type TestEnv } from "../harness";
import { orderingScenario, tablet } from "../ordering/fixtures";
import { signUpRestaurant } from "../../../src/application/access/sign-up-restaurant";
import { restaurantFromHeaders } from "../../../src/actions/_errors";
import type { Auth } from "../../../src/infra/auth/auth";

/** Restaurante do erro pelos cookies da requisição (spec 027, R3), com o Better Auth de verdade. */
const auth = (env: TestEnv) => (env.deps as unknown as { betterAuth: Auth }).betterAuth;
const deps = (env: TestEnv) => env.deps as TestEnv["deps"] & { betterAuth: Auth };

async function loggedManager(env: TestEnv) {
  const email = `erro-${crypto.randomUUID()}@teste.com.br`;
  const r = await signUpRestaurant(
    env.deps,
    { restaurantName: "Cantina", userName: "Ana", email, password: "senha-forte-123" },
    { channel: "test" },
  );
  if (!r.ok) throw new Error("cadastro falhou");
  await env.deps.auth.markEmailVerified(r.value.userId);
  const res = await auth(env).api.signInEmail({
    body: { email, password: "senha-forte-123" },
    asResponse: true,
  });
  const cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  return { ...r.value, cookie };
}

describe("restaurantFromHeaders", () => {
  it("pela sessão da equipe", async () => {
    const env = testEnv();
    const m = await loggedManager(env);
    expect(await restaurantFromHeaders(deps(env), new Headers({ cookie: m.cookie }))).toBe(m.restaurantId);
  });

  it("pelo cookie do celular e do tablet", async () => {
    const env = testEnv();
    const m = await newRestaurant(env, "TABLE");
    const s = await orderingScenario(env, m);
    expect(await restaurantFromHeaders(deps(env), new Headers({ cookie: `menu_access=${s.cookie}` }))).toBe(
      m.restaurantId,
    );
    const t = await tablet(env, m, s.table.tableId);
    expect(
      await restaurantFromHeaders(
        deps(env),
        new Headers({ cookie: `outro=1; menu_tablet=${encodeURIComponent(t)}` }),
      ),
    ).toBe(m.restaurantId);
  });

  it("sem cookie, ou com sessão falsa: desconhecido", async () => {
    const env = testEnv();
    expect(await restaurantFromHeaders(deps(env), new Headers())).toBeNull();
    expect(
      await restaurantFromHeaders(
        deps(env),
        new Headers({ cookie: "better-auth.session_token=falso.assinatura" }),
      ),
    ).toBeNull();
  });
});

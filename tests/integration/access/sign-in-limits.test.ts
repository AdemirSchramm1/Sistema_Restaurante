import { describe, expect, it } from "vitest";
import { newRestaurant, testEnv } from "../harness";
import { guardSignIn } from "../../../src/application/access/attempt-guard";
import type { Auth } from "../../../src/infra/auth/auth";

/** Spec 023, US1: login de verdade pelo Better Auth, com a contagem no PostgreSQL. */
describe("limite do login com o Better Auth (spec 023, US1)", () => {
  async function scenario() {
    const env = testEnv();
    const m = await newRestaurant(env, "TABLE");
    const { rows } = await (
      await import("../harness")
    )
      .ownerTestDb()
      .$client.query("select email from users where id = $1", [m.userId]);
    const email: string = rows[0].email;
    const auth = (env.deps as unknown as { betterAuth: Auth }).betterAuth;
    const login = (password: string, ip: string, who = email) =>
      guardSignIn(env.deps, { email: who, ip }, async () => {
        try {
          await auth.api.signInEmail({ body: { email: who, password } });
          return true;
        } catch {
          return false;
        }
      });
    return { env, email, login };
  }

  it("a 11ª senha errada em 15 minutos é recusada mesmo com a senha certa e de outro IP", async () => {
    const { login } = await scenario();
    for (let i = 0; i < 10; i++)
      expect((await login(`errada-${i}`, `198.51.100.${i}`)).ok ? "entrou" : "recusa").toBe("recusa");
    expect(await login("senha-forte-123", "198.51.100.200")).toMatchObject({
      ok: false,
      error: { code: "TOO_MANY_ATTEMPTS", details: { retryAfterSeconds: 900 } },
    });
  });

  it("passada a janela, a senha certa entra e zera a contagem", async () => {
    const { env, login } = await scenario();
    for (let i = 0; i < 10; i++) await login(`errada-${i}`, `198.51.100.${i}`);
    env.clock.advance(15 * 60 * 1000);
    expect(await login("senha-forte-123", "198.51.100.201")).toEqual({ ok: true, value: null });
    for (let i = 0; i < 9; i++) await login(`errada-${i}`, `198.51.101.${i}`);
    expect(await login("senha-forte-123", "198.51.101.200")).toEqual({ ok: true, value: null });
  });

  it("e-mail sem conta tem a mesma resposta e o mesmo limite", async () => {
    const { login } = await scenario();
    const nobody = `ninguem-${Date.now()}@teste.com.br`;
    for (let i = 0; i < 10; i++)
      expect(await login("qualquer-1", `192.0.2.${i}`, nobody)).toEqual({
        ok: false,
        error: { code: "INVALID_CREDENTIALS" },
      });
    expect((await login("qualquer-1", "192.0.2.99", nobody)).ok).toBe(false);
    expect(await login("qualquer-1", "192.0.2.98", nobody)).toMatchObject({
      error: { code: "TOO_MANY_ATTEMPTS" },
    });
  });
});

import { afterEach, describe, expect, it } from "vitest";
import { newRestaurant, ownerTestDb, testEnv, type TestEnv } from "../harness";
import { otherInstance } from "../instances";
import {
  guardByIp,
  guardPasswordResetRequest,
  guardSignIn,
} from "../../../src/application/access/attempt-guard";
import type { Deps } from "../../../src/application/ports";
import type { Auth } from "../../../src/infra/auth/auth";
import { ok } from "../../../src/domain/shared/result";

/**
 * Spec 028, US4: os limites da spec 023 (login, esqueci a senha, cadastro, convite) com duas
 * instâncias de verdade, cada uma com o seu pool e o seu Better Auth, em paralelo: nada fica na
 * memória de uma instância.
 */

const closers: (() => Promise<void>)[] = [];
afterEach(async () => {
  while (closers.length) await closers.pop()!();
});
function twoInstances(env: TestEnv): [Deps, Deps] {
  const b = otherInstance(env);
  closers.push(b.close);
  return [env.deps, b.deps];
}
const authOf = (deps: Deps) => (deps as unknown as { betterAuth: Auth }).betterAuth;
const codeOf = (r: { ok: boolean; error?: { code: string } }) => (r.ok ? "OK" : r.error!.code);

describe("limites do acesso com duas instâncias (spec 028, US4)", () => {
  it("login: 10 senhas erradas divididas entre as duas, em paralelo; a 11ª é recusada nas duas, mesmo certa", async () => {
    const env = testEnv();
    const instances = twoInstances(env);
    const m = await newRestaurant(env, "TABLE");
    const email = (await ownerTestDb().$client.query("select email from users where id = $1", [m.userId]))
      .rows[0].email as string;
    const login = (deps: Deps, password: string, ip: string) =>
      guardSignIn(deps, { email, ip }, async () => {
        try {
          await authOf(deps).api.signInEmail({ body: { email, password } });
          return true;
        } catch {
          return false;
        }
      });
    const wrong = await Promise.all(
      Array.from({ length: 10 }, (_, i) => login(instances[i % 2]!, `errada-${i}`, `198.51.100.${i}`)),
    );
    expect(wrong.map(codeOf)).toEqual(Array(10).fill("INVALID_CREDENTIALS"));
    for (const deps of instances)
      expect(await login(deps, "senha-forte-123", "198.51.100.99")).toMatchObject({
        ok: false,
        error: { code: "TOO_MANY_ATTEMPTS", details: { retryAfterSeconds: 900 } },
      });
  });

  it("esqueci a senha: no máximo 3 e-mails por hora para o mesmo endereço, venha o pedido da instância que vier", async () => {
    const env = testEnv();
    const instances = twoInstances(env);
    let sent = 0;
    const r = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        guardPasswordResetRequest(
          instances[i % 2]!,
          { email: "dona@teste.com.br", ip: `192.0.2.${i}` },
          async () => {
            sent++;
          },
        ),
      ),
    );
    expect(r.every((x) => x.ok)).toBe(true);
    expect(sent).toBe(3);
  });

  it("cadastro (5 por IP por hora) e convite (20 por IP em 10 minutos) somam entre as instâncias", async () => {
    const env = testEnv();
    const instances = twoInstances(env);
    const run = (limit: "signUpByIp" | "invitationAcceptByIp", n: number) =>
      Promise.all(
        Array.from({ length: n }, (_, i) =>
          guardByIp(instances[i % 2]!, limit, "203.0.113.80", async () => ok(null)),
        ),
      );
    const signUps = await run("signUpByIp", 7);
    expect(signUps.filter((x) => x.ok)).toHaveLength(5);
    const invites = await run("invitationAcceptByIp", 24);
    expect(invites.filter((x) => x.ok)).toHaveLength(20);
    expect(invites.filter((x) => !x.ok).map(codeOf)).toEqual(Array(4).fill("TOO_MANY_ATTEMPTS"));
  });
});

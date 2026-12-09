import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { ownerTestDb, testEnv, type TestEnv } from "../harness";
import { countingEnv } from "./counting";

/**
 * Spec 020, US2 cenário 2: a sessão do Better Auth (sessão e usuário) sai de uma consulta só. Roda
 * em toda tela, atualização automática e Server Action. Antes: 2 consultas em série.
 */
describe("sessão numa consulta (spec 020, FR-003)", () => {
  let env: TestEnv;
  let counting: ReturnType<typeof countingEnv>;

  beforeEach(() => {
    env = testEnv();
    counting = countingEnv(env);
  });
  afterEach(async () => {
    await counting.close();
  });

  it("getSession com cookie válido faz 1 consulta e devolve o usuário", async () => {
    const auth = counting.deps.betterAuth;
    const email = `sessao-${Date.now()}@teste.com.br`;
    await auth.api.signUpEmail({ body: { email, password: "senha-forte-123", name: "Ana" } });
    // Spec 025: só entra quem confirmou o e-mail.
    await ownerTestDb().execute(sql`update users set email_verified = true where email = ${email}`);
    const res = await auth.api.signInEmail({
      body: { email, password: "senha-forte-123" },
      asResponse: true,
    });
    const cookie = res.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");

    counting.take();
    const session = await auth.api.getSession({ headers: new Headers({ cookie }) });

    expect(session?.user.name).toBe("Ana");
    expect(counting.take()).toBe(1);
  });

  it("cookie de sessão que não existe: nenhuma sessão", async () => {
    const session = await counting.deps.betterAuth.api.getSession({
      headers: new Headers({ cookie: "better-auth.session_token=nao-existe.assinatura" }),
    });
    expect(session).toBeNull();
  });
});

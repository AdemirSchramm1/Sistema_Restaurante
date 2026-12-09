import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { ownerTestDb, testEnv, type TestEnv } from "../harness";
import { signUpRestaurant } from "../../../src/application/access/sign-up-restaurant";
import { resendEmailConfirmation } from "../../../src/application/access/email-confirmation";
import { inviteMember } from "../../../src/application/access/invite-member";
import { acceptInvitation } from "../../../src/application/access/accept-invitation";
import { resolveContext } from "../../../src/application/access/resolve-context";
import type { Auth } from "../../../src/infra/auth/auth";

const PASSWORD = "senha-forte-123";
const input = (email: string) => ({
  restaurantName: "Cantina da Praça",
  userName: "Ana",
  email,
  password: PASSWORD,
});
const auth = (env: TestEnv) => (env.deps as unknown as { betterAuth: Auth }).betterAuth;

const confirmationLink = (text: string) => {
  const m = /(http\S+\/api\/auth\/verify-email\?\S+)/.exec(text);
  if (!m?.[1]) throw new Error("link de confirmação não encontrado");
  return new URL(m[1]);
};

async function verified(email: string) {
  const r = await ownerTestDb().execute(sql`select email_verified from users where email = ${email}`);
  return (r.rows[0] as { email_verified: boolean } | undefined)?.email_verified;
}

async function signIn(env: TestEnv, email: string, password = PASSWORD) {
  return auth(env).api.signInEmail({ body: { email, password }, asResponse: true });
}

/** Abre o link do e-mail como o navegador: devolve para onde ele manda e se criou sessão. */
async function openLink(env: TestEnv, link: URL) {
  const res = await auth(env).handler(new Request(link, { redirect: "manual" }));
  return { status: res.status, location: res.headers.get("location"), cookies: res.headers.getSetCookie() };
}

describe("o dono confirma o e-mail no cadastro (spec 025, US1)", () => {
  it("cadastro não cria sessão e manda o link de confirmação", async () => {
    const env = testEnv();
    const r = await signUpRestaurant(env.deps, input(" Ana@Exemplo.com.br "), { channel: "test" });
    expect(r.ok).toBe(true);
    expect(await verified("ana@exemplo.com.br")).toBe(false);
    const sessions = await ownerTestDb().execute(sql`select count(*)::int as n from sessions`);
    expect(sessions.rows[0]).toEqual({ n: 0 });

    const mail = env.mailer.last("ana@exemplo.com.br");
    expect(mail?.subject).toBe("Confirme seu e-mail");
    expect(mail?.text).toContain("Olá, Ana.");
    expect(mail?.text).toContain("O link vale por 24 horas.");
    const link = confirmationLink(mail!.text);
    expect(link.origin + link.pathname).toBe("http://localhost:3000/api/auth/verify-email");
    expect(link.searchParams.get("callbackURL")).toBe("/confirmar-email");
  });

  it("e-mail já cadastrado continua dando EMAIL_IN_USE, sem restaurante a mais", async () => {
    const env = testEnv();
    await signUpRestaurant(env.deps, input("ana@exemplo.com.br"), { channel: "test" });
    const again = await signUpRestaurant(env.deps, input("ANA@exemplo.com.br"), { channel: "test" });
    expect(again).toMatchObject({ ok: false, error: { code: "EMAIL_IN_USE", field: "email" } });
    const n = await ownerTestDb().execute(sql`select count(*)::int as n from restaurants`);
    expect(n.rows[0]).toEqual({ n: 1 });
    expect(env.mailer.sent.filter((m) => m.to === "ana@exemplo.com.br")).toHaveLength(1);
  });

  it("entrar sem confirmar é recusado e manda um novo link; senha errada não", async () => {
    const env = testEnv();
    await signUpRestaurant(env.deps, input("ana@exemplo.com.br"), { channel: "test" });
    const wrong = await signIn(env, "ana@exemplo.com.br", "senha-errada-123");
    expect(wrong.status).toBe(401);
    expect(env.mailer.sent).toHaveLength(1);

    const res = await signIn(env, "ana@exemplo.com.br");
    expect(res.status).toBe(403);
    expect(((await res.json()) as { code: string }).code).toBe("EMAIL_NOT_VERIFIED");
    expect(env.mailer.sent).toHaveLength(2);
  });

  it("o link confirma o e-mail, entra e vai para /confirmar-email", async () => {
    const env = testEnv();
    await signUpRestaurant(env.deps, input("ana@exemplo.com.br"), { channel: "test" });
    const opened = await openLink(env, confirmationLink(env.mailer.last()!.text));
    expect(opened.status).toBe(302);
    expect(opened.location).toBe("/confirmar-email");
    expect(opened.cookies.some((c) => c.startsWith("better-auth.session_token="))).toBe(true);
    expect(await verified("ana@exemplo.com.br")).toBe(true);
    expect((await signIn(env, "ana@exemplo.com.br")).status).toBe(200);

    // De novo, o mesmo link não entra sozinho: o e-mail já está confirmado.
    const again = await openLink(env, confirmationLink(env.mailer.last()!.text));
    expect(again.location).toBe("/confirmar-email");
    expect(again.cookies).toEqual([]);
  });

  it("link adulterado volta para /confirmar-email com o erro, sem sessão", async () => {
    const env = testEnv();
    await signUpRestaurant(env.deps, input("ana@exemplo.com.br"), { channel: "test" });
    const link = confirmationLink(env.mailer.last()!.text);
    link.searchParams.set("token", link.searchParams.get("token")! + "x");
    const opened = await openLink(env, link);
    expect(opened.location).toBe("/confirmar-email?error=INVALID_TOKEN");
    expect(opened.cookies).toEqual([]);
    expect(await verified("ana@exemplo.com.br")).toBe(false);
  });
});

describe("limite de e-mails de confirmação (spec 025, US3)", () => {
  it("Reenviar manda até completar 5 e recusa o 6º com EMAIL_CONFIRMATION_LIMIT", async () => {
    const env = testEnv();
    await signUpRestaurant(env.deps, input("ana@exemplo.com.br"), { channel: "test" });
    for (let i = 0; i < 4; i++)
      expect((await resendEmailConfirmation(env.deps, "Ana@Exemplo.com.br")).ok).toBe(true);
    expect(env.mailer.sent).toHaveLength(5);
    const sixth = await resendEmailConfirmation(env.deps, "ana@exemplo.com.br");
    expect(sixth).toMatchObject({ ok: false, error: { code: "EMAIL_CONFIRMATION_LIMIT" } });
    expect(env.mailer.sent).toHaveLength(5);
  });

  it("entrar sem confirmar também conta e para de mandar no limite", async () => {
    const env = testEnv();
    await signUpRestaurant(env.deps, input("ana@exemplo.com.br"), { channel: "test" });
    for (let i = 0; i < 6; i++) expect((await signIn(env, "ana@exemplo.com.br")).status).toBe(403);
    expect(env.mailer.sent).toHaveLength(5);
  });

  it("Reenviar para e-mail sem conta ou já confirmado responde igual e não manda nada", async () => {
    const env = testEnv();
    expect((await resendEmailConfirmation(env.deps, "ninguem@exemplo.com.br")).ok).toBe(true);
    await signUpRestaurant(env.deps, input("ana@exemplo.com.br"), { channel: "test" });
    await openLink(env, confirmationLink(env.mailer.last()!.text));
    expect((await resendEmailConfirmation(env.deps, "ana@exemplo.com.br")).ok).toBe(true);
    expect(env.mailer.sent).toHaveLength(1);
  });

  it("e-mail inválido no Reenviar → VALIDATION", async () => {
    const env = testEnv();
    expect(await resendEmailConfirmation(env.deps, "sem-arroba")).toMatchObject({
      ok: false,
      error: { code: "VALIDATION", field: "email" },
    });
  });
});

describe("a equipe não sente diferença (spec 025, US2)", () => {
  it("aceitar o convite confirma o e-mail e entra sem segundo e-mail", async () => {
    const env = testEnv();
    const owner = await signUpRestaurant(env.deps, input("ana@exemplo.com.br"), { channel: "test" });
    if (!owner.ok) throw new Error("cadastro");
    const manager = await resolveContext(env.deps, owner.value.userId, { channel: "test" });
    await inviteMember(env.deps, manager!, { email: "chef@exemplo.com", roles: ["CHEF"] });
    const token = /\/convite\/([A-Za-z0-9_-]+)/.exec(env.mailer.last("chef@exemplo.com")!.text)![1]!;
    const r = await acceptInvitation(
      env.deps,
      { token, name: "Chef Bia", password: PASSWORD },
      { channel: "test" },
    );
    expect(r.ok).toBe(true);
    expect(await verified("chef@exemplo.com")).toBe(true);
    expect((await signIn(env, "chef@exemplo.com")).status).toBe(200);
    expect(env.mailer.sent.filter((m) => m.to === "chef@exemplo.com")).toHaveLength(1);
  });

  it("redefinir a senha pelo link do e-mail confirma o e-mail", async () => {
    const env = testEnv();
    await signUpRestaurant(env.deps, input("ana@exemplo.com.br"), { channel: "test" });
    await auth(env).api.requestPasswordReset({
      body: { email: "ana@exemplo.com.br", redirectTo: "/redefinir-senha" },
    });
    const text = env.mailer.last("ana@exemplo.com.br")!.text;
    const token = /reset-password\/([A-Za-z0-9_-]+)/.exec(text)![1]!;
    await auth(env).api.resetPassword({ body: { newPassword: "outra-senha-456", token } });
    expect(await verified("ana@exemplo.com.br")).toBe(true);
    expect((await signIn(env, "ana@exemplo.com.br", "outra-senha-456")).status).toBe(200);
  });
});

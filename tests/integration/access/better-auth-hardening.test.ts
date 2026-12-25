import { afterAll, describe, expect, it, inject } from "vitest";
import { FixedClock, newRestaurant, ownerTestDb, testDb, testEnv } from "../harness";
import { createDb } from "../../../src/infra/db/db";
import { makeDeps } from "../../../src/infra/deps";
import { MemoryMailer } from "../../../src/infra/mailer/memory";
import { memoryPhotoStorage } from "../../../src/infra/photos/memory-storage";
import { sharpProcessor } from "../../../src/infra/photos/sharp-processor";
import type { MailMessage, Mailer } from "../../../src/application/ports";
import type { Db } from "../../../src/infra/db/db";

/** Spec 023, US2 e US4: a rota /api/auth fechada e limitada, e a redefinição de senha. */
const other = createDb(inject("appUrl"), 2);
afterAll(() => other.$client.end());

function instance(db: Db, opts: { mailer?: Mailer; background?: (p: Promise<unknown>) => void } = {}) {
  return makeDeps({
    db,
    mailer: opts.mailer ?? new MemoryMailer(),
    clock: new FixedClock(new Date()),
    appUrl: "http://localhost:3000",
    authSecret: "segredo-de-teste-com-mais-de-32-caracteres",
    photos: { processor: sharpProcessor, storage: memoryPhotoStorage() },
    authBackground: opts.background,
  });
}
const call = (deps: ReturnType<typeof instance>, method: string, path: string, ip: string, body?: unknown) =>
  deps.betterAuth.handler(
    new Request(`http://localhost:3000/api/auth${path}`, {
      method,
      headers: { "content-type": "application/json", origin: "http://localhost:3000", "x-forwarded-for": ip },
      body: body ? JSON.stringify(body) : undefined,
    }),
  );
let n = 0;
const ip = () => `100.70.${Math.floor(Date.now() / 1000) % 250}.${++n}`;

describe("rota /api/auth (spec 023, US4)", () => {
  it("caminhos que o app só usa pela tela respondem 404", async () => {
    const deps = instance(testDb());
    const body = {
      email: "a@teste.com.br",
      password: "senha-forte-123",
      name: "A",
      token: "x",
      newPassword: "x",
    };
    const got = [];
    for (const p of ["/sign-up/email", "/sign-in/email", "/request-password-reset", "/reset-password"])
      got.push(`${p} ${(await call(deps, "POST", p, ip(), body)).status}`);
    expect(got).toEqual([
      "/sign-up/email 404",
      "/sign-in/email 404",
      "/request-password-reset 404",
      "/reset-password 404",
    ]);
  });

  it("o link do e-mail tem limite por IP com a contagem no PostgreSQL, valendo entre duas instâncias", async () => {
    const a = instance(testDb());
    const b = instance(other);
    const who = ip();
    const statuses = [];
    for (let i = 0; i < 22; i++)
      statuses.push(
        (await call(i % 2 ? b : a, "GET", `/reset-password/token-${i}?callbackURL=%2F`, who)).status,
      );
    expect(statuses.slice(0, 20).every((s) => s !== 429)).toBe(true);
    expect(statuses.slice(20)).toEqual([429, 429]);
    const { rows } = await ownerTestDb().$client.query(
      "select count(*)::int as n from rate_limits where key like $1",
      [`auth:${who}|%`],
    );
    expect(rows[0].n).toBe(1);
  });

  it("a leitura da sessão (renovação que o casco chama ao abrir a tela) não conta no limite nem grava no banco", async () => {
    const deps = instance(testDb());
    const who = ip();
    const statuses = new Set<number>();
    for (let i = 0; i < 70; i++) statuses.add((await call(deps, "GET", "/get-session", who)).status);
    expect([...statuses]).toEqual([200]);
    const { rows } = await ownerTestDb().$client.query(
      "select count(*)::int as n from rate_limits where key like $1",
      [`auth:${who}|%`],
    );
    expect(rows[0].n).toBe(0);
  });
});

describe("redefinir a senha (spec 023, US2)", () => {
  it("encerra as sessões abertas da pessoa", async () => {
    const env = testEnv();
    const m = await newRestaurant(env, "TABLE");
    const { rows } = await ownerTestDb().$client.query("select email from users where id = $1", [m.userId]);
    const auth = (env.deps as unknown as ReturnType<typeof instance>).betterAuth;
    const signed = await auth.api.signInEmail({
      body: { email: rows[0].email, password: "senha-forte-123" },
    });
    const count = async () =>
      (
        await ownerTestDb().$client.query("select count(*)::int as n from sessions where user_id = $1", [
          m.userId,
        ])
      ).rows[0].n;
    expect(signed.token).toBeTruthy();
    expect(await count()).toBeGreaterThan(0);

    await auth.api.requestPasswordReset({ body: { email: rows[0].email, redirectTo: "/redefinir-senha" } });
    const token = /reset-password\/([^?\s]+)/.exec(env.mailer.last(rows[0].email)!.text)![1]!;
    await auth.api.resetPassword({ body: { newPassword: "outra-senha-456", token } });
    expect(await count()).toBe(0);
  });

  it("o e-mail sai depois da resposta: a resposta não espera o envio (tempo igual com e sem conta)", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const sent: MailMessage[] = [];
    const slowMailer: Mailer = {
      async send(msg) {
        await gate;
        sent.push(msg);
      },
    };
    const background: Promise<unknown>[] = [];
    const env = testEnv();
    const m = await newRestaurant(env, "TABLE");
    const { rows } = await ownerTestDb().$client.query("select email from users where id = $1", [m.userId]);
    const deps = instance(testDb(), { mailer: slowMailer, background: (p) => background.push(p) });

    await deps.betterAuth.api.requestPasswordReset({
      body: { email: rows[0].email, redirectTo: "/redefinir-senha" },
    });
    expect(sent).toHaveLength(0);
    expect(background).toHaveLength(1);
    release();
    await Promise.all(background);
    expect(sent.map((s) => s.to)).toEqual([rows[0].email]);
  });
});

import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { ownerTestDb, testEnv } from "../harness";

const DAY = 24 * 60 * 60 * 1000;

describe("registro de e-mails de confirmação (spec 025, US3)", () => {
  it("grava até 5 por endereço em 30 dias e recusa o 6º", async () => {
    const env = testEnv();
    const results: boolean[] = [];
    for (let i = 0; i < 6; i++)
      results.push(await env.deps.emailSends.tryRecordConfirmation("ana@exemplo.com"));
    expect(results).toEqual([true, true, true, true, true, false]);
    expect(await env.deps.emailSends.confirmationsInWindow("ana@exemplo.com")).toBe(5);
    // Outro endereço tem a própria conta.
    expect(await env.deps.emailSends.tryRecordConfirmation("bia@exemplo.com")).toBe(true);
    const rows = await ownerTestDb().execute(
      sql`select email, kind, count(*)::int as n from email_sends group by email, kind order by email`,
    );
    expect(rows.rows).toEqual([
      { email: "ana@exemplo.com", kind: "CONFIRMATION", n: 5 },
      { email: "bia@exemplo.com", kind: "CONFIRMATION", n: 1 },
    ]);
  });

  it("conta o endereço sem diferença de maiúsculas e espaços", async () => {
    const env = testEnv();
    await env.deps.emailSends.tryRecordConfirmation(" Ana@Exemplo.com ");
    expect(await env.deps.emailSends.confirmationsInWindow("ana@exemplo.com")).toBe(1);
  });

  it("envio com mais de 30 dias não conta mais", async () => {
    const env = testEnv();
    for (let i = 0; i < 5; i++) await env.deps.emailSends.tryRecordConfirmation("ana@exemplo.com");
    env.clock.advance(30 * DAY - 1);
    expect(await env.deps.emailSends.tryRecordConfirmation("ana@exemplo.com")).toBe(false);
    env.clock.advance(1);
    expect(await env.deps.emailSends.confirmationsInWindow("ana@exemplo.com")).toBe(0);
    expect(await env.deps.emailSends.tryRecordConfirmation("ana@exemplo.com")).toBe(true);
  });

  it("10 pedidos ao mesmo tempo gravam só 5", async () => {
    const env = testEnv();
    const results = await Promise.all(
      Array.from({ length: 10 }, () => env.deps.emailSends.tryRecordConfirmation("ana@exemplo.com")),
    );
    expect(results.filter(Boolean)).toHaveLength(5);
    expect(await env.deps.emailSends.confirmationsInWindow("ana@exemplo.com")).toBe(5);
  });

  it("a aplicação só insere: não edita nem apaga envio", async () => {
    const env = testEnv();
    await env.deps.emailSends.tryRecordConfirmation("ana@exemplo.com");
    const app = (await import("../harness")).testDb();
    await expect(app.execute(sql`update email_sends set email = 'x@y.com'`)).rejects.toThrow();
    await expect(app.execute(sql`delete from email_sends`)).rejects.toThrow();
  });
});

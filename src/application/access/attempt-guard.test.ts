import { describe, expect, it, vi } from "vitest";
import type { AttemptLimiter, Deps } from "../ports";
import { err, ok } from "@/domain/shared/result";
import { guardByIp, guardPasswordResetRequest, guardSignIn } from "./attempt-guard";

/** Limitador em memória com a mesma regra do PostgreSQL (janela fixa), sem relógio: janela infinita. */
function memoryLimiter() {
  const counts = new Map<string, number>();
  const limiter: AttemptLimiter = {
    async consume(key, rule) {
      const c = (counts.get(key) ?? 0) + 1;
      counts.set(key, c);
      return c <= rule.max
        ? { allowed: true, retryAfterSeconds: 0 }
        : { allowed: false, retryAfterSeconds: 125 };
    },
    async consumeAll(entries) {
      const all = await Promise.all(entries.map((e) => limiter.consume(e.key, e.rule)));
      return all.find((v) => !v.allowed) ?? { allowed: true, retryAfterSeconds: 0 };
    },
    async release(key) {
      counts.set(key, Math.max(0, (counts.get(key) ?? 0) - 1));
    },
    async reset(key) {
      counts.delete(key);
    },
  };
  return { limiter, counts };
}
const depsWith = (attempts: AttemptLimiter) => ({ attempts }) as unknown as Deps;
const tooMany = { ok: false, error: { code: "TOO_MANY_ATTEMPTS", details: { retryAfterSeconds: 125 } } };

describe("entrar (spec 023, US1)", () => {
  it("10 senhas erradas para o mesmo e-mail, de IPs diferentes: a 11ª nem chega a testar a senha", async () => {
    const { limiter } = memoryLimiter();
    const deps = depsWith(limiter);
    const tryLogin = vi.fn(async () => false);
    for (let i = 0; i < 10; i++)
      expect(
        await guardSignIn(deps, { email: "Dono@teste.com", ip: `198.51.100.${i}` }, tryLogin),
      ).toMatchObject({
        ok: false,
        error: { code: "INVALID_CREDENTIALS" },
      });
    const r = await guardSignIn(deps, { email: "dono@teste.com ", ip: "198.51.100.99" }, tryLogin);
    expect(r).toEqual(tooMany);
    expect(tryLogin).toHaveBeenCalledTimes(10);
  });

  it("10 senhas erradas do mesmo IP, e-mails diferentes: o IP espera", async () => {
    const deps = depsWith(memoryLimiter().limiter);
    const tryLogin = vi.fn(async () => false);
    for (let i = 0; i < 10; i++)
      await guardSignIn(deps, { email: `p${i}@teste.com`, ip: "203.0.113.9" }, tryLogin);
    expect(await guardSignIn(deps, { email: "outra@teste.com", ip: "203.0.113.9" }, tryLogin)).toEqual(
      tooMany,
    );
    expect(tryLogin).toHaveBeenCalledTimes(10);
  });

  it("login certo não conta: 30 pessoas entram pelo mesmo Wi-Fi", async () => {
    const deps = depsWith(memoryLimiter().limiter);
    for (let i = 0; i < 30; i++)
      expect(
        await guardSignIn(deps, { email: `p${i}@teste.com`, ip: "203.0.113.9" }, async () => true),
      ).toEqual(ok(null));
  });

  it("login certo zera a contagem do e-mail", async () => {
    const { limiter, counts } = memoryLimiter();
    const deps = depsWith(limiter);
    for (let i = 0; i < 9; i++)
      await guardSignIn(deps, { email: "a@teste.com", ip: `10.0.0.${i}` }, async () => false);
    await guardSignIn(deps, { email: "a@teste.com", ip: "10.0.1.1" }, async () => true);
    expect(counts.has("signInByEmail:a@teste.com")).toBe(false);
  });

  it("e-mail bloqueado não gasta a vez do IP (colega no mesmo Wi-Fi)", async () => {
    const { limiter, counts } = memoryLimiter();
    const deps = depsWith(limiter);
    for (let i = 0; i < 10; i++)
      await guardSignIn(deps, { email: "a@teste.com", ip: `10.0.0.${i}` }, async () => false);
    for (let i = 0; i < 5; i++)
      await guardSignIn(deps, { email: "a@teste.com", ip: "10.9.9.9" }, async () => false);
    expect(counts.get("signInByIp:10.9.9.9")).toBe(0);
  });
});

describe("esqueci a senha (spec 023, US2)", () => {
  it("no máximo 3 e-mails por hora para o mesmo endereço; acima disso responde igual, sem mandar", async () => {
    const deps = depsWith(memoryLimiter().limiter);
    const send = vi.fn(async () => {});
    for (let i = 0; i < 5; i++)
      expect(
        await guardPasswordResetRequest(deps, { email: "Vitima@teste.com", ip: `198.51.100.${i}` }, send),
      ).toEqual(ok(null));
    expect(send).toHaveBeenCalledTimes(3);
  });

  it("no máximo 5 pedidos por hora do mesmo IP; o 6º recebe a mensagem de espera", async () => {
    const deps = depsWith(memoryLimiter().limiter);
    const send = vi.fn(async () => {});
    for (let i = 0; i < 5; i++)
      await guardPasswordResetRequest(deps, { email: `p${i}@teste.com`, ip: "203.0.113.1" }, send);
    expect(await guardPasswordResetRequest(deps, { email: "p9@teste.com", ip: "203.0.113.1" }, send)).toEqual(
      tooMany,
    );
    expect(send).toHaveBeenCalledTimes(5);
  });
});

describe("limite por IP: redefinir senha, criar conta e aceitar convite (spec 023, US2 e US3)", () => {
  it("passa o resultado da ação adiante e recusa acima do máximo, sem rodar a ação", async () => {
    const deps = depsWith(memoryLimiter().limiter);
    const action = vi.fn(async () => ok("feito"));
    for (let i = 0; i < 10; i++)
      expect(await guardByIp(deps, "resetByIp", "1.2.3.4", action)).toEqual(ok("feito"));
    expect(await guardByIp(deps, "resetByIp", "1.2.3.4", action)).toEqual(tooMany);
    expect(action).toHaveBeenCalledTimes(10);
  });

  it("criar conta: erro de digitação devolve a vez; e-mail já cadastrado conta", async () => {
    const { limiter, counts } = memoryLimiter();
    const deps = depsWith(limiter);
    const typo = { refundWhen: ["VALIDATION", "WEAK_PASSWORD"] as const };
    await guardByIp(deps, "signUpByIp", "1.2.3.4", async () => err("WEAK_PASSWORD", "password"), typo);
    await guardByIp(deps, "signUpByIp", "1.2.3.4", async () => err("VALIDATION", "restaurantName"), typo);
    expect(counts.get("signUpByIp:1.2.3.4")).toBe(0);
    await guardByIp(deps, "signUpByIp", "1.2.3.4", async () => err("EMAIL_IN_USE", "email"), typo);
    expect(counts.get("signUpByIp:1.2.3.4")).toBe(1);
  });

  it("cada limite conta separado: convites não gastam a vez de redefinir senha", async () => {
    const deps = depsWith(memoryLimiter().limiter);
    for (let i = 0; i < 20; i++)
      await guardByIp(deps, "invitationAcceptByIp", "1.2.3.4", async () => ok(null));
    expect(await guardByIp(deps, "invitationAcceptByIp", "1.2.3.4", async () => ok(null))).toEqual(tooMany);
    expect(await guardByIp(deps, "resetByIp", "1.2.3.4", async () => ok(null))).toEqual(ok(null));
  });
});

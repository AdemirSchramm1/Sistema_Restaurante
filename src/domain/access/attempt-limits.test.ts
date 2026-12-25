import { describe, expect, it } from "vitest";
import { ATTEMPT_LIMITS, attemptKey, verdictOf, waitMinutes } from "./attempt-limits";

describe("limites de tentativas (spec 023, FR-001)", () => {
  it("segue a tabela da spec", () => {
    expect(ATTEMPT_LIMITS).toEqual({
      signInByEmail: { windowSeconds: 15 * 60, max: 10 },
      signInByIp: { windowSeconds: 5 * 60, max: 10 },
      resetRequestByRecipient: { windowSeconds: 60 * 60, max: 3 },
      resetRequestByIp: { windowSeconds: 60 * 60, max: 5 },
      resetByIp: { windowSeconds: 10 * 60, max: 10 },
      signUpByIp: { windowSeconds: 60 * 60, max: 5 },
      invitationAcceptByIp: { windowSeconds: 10 * 60, max: 20 },
      // Avisos de erro do navegador (spec 027, US2.4): ninguém gasta a cota do Sentry.
      clientErrorByIp: { windowSeconds: 5 * 60, max: 30 },
    });
  });
});

describe("chave da contagem (spec 023, FR-003)", () => {
  it("e-mail em minúsculas e sem espaços: a mesma conta tem uma contagem só", () => {
    expect(attemptKey("signInByEmail", "  Dono@Teste.COM ")).toBe("signInByEmail:dono@teste.com");
  });

  it("IP como veio; sem IP, todos dividem a chave 'desconhecido'", () => {
    expect(attemptKey("signInByIp", "203.0.113.7")).toBe("signInByIp:203.0.113.7");
    expect(attemptKey("signInByIp", null)).toBe("signInByIp:desconhecido");
    expect(attemptKey("signInByIp", "  ")).toBe("signInByIp:desconhecido");
  });

  it("cada limite tem a sua chave: e-mail no login e no esqueci a senha não se misturam", () => {
    expect(attemptKey("resetRequestByRecipient", "a@b.com")).not.toBe(attemptKey("signInByEmail", "a@b.com"));
  });
});

describe("minutos de espera da mensagem (spec 023, FR-002)", () => {
  it("arredonda para cima, com mínimo de 1 minuto", () => {
    expect(waitMinutes(1)).toBe(1);
    expect(waitMinutes(60)).toBe(1);
    expect(waitMinutes(61)).toBe(2);
    expect(waitMinutes(14 * 60 + 1)).toBe(15);
    expect(waitMinutes(0)).toBe(1);
  });
});

describe("resultado de várias chaves (spec 028)", () => {
  it("passa só se todas passaram; recusada, espera o maior tempo entre as recusadas", () => {
    expect(verdictOf([{ allowed: true, retryAfterSeconds: 0 }])).toEqual({
      allowed: true,
      retryAfterSeconds: 0,
    });
    expect(
      verdictOf([
        { allowed: false, retryAfterSeconds: 30 },
        { allowed: true, retryAfterSeconds: 0 },
        { allowed: false, retryAfterSeconds: 3000 },
      ]),
    ).toEqual({ allowed: false, retryAfterSeconds: 3000 });
    expect(verdictOf([])).toEqual({ allowed: true, retryAfterSeconds: 0 });
  });
});

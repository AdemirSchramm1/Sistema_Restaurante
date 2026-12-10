import { describe, expect, it } from "vitest";
import { cleanReport, describeError, isTestError, MonitoringTestError } from "./report";

describe("describeError (spec 027)", () => {
  it("lê nome, mensagem e pilha de um Error", () => {
    const e = new TypeError("falhou");
    expect(describeError(e)).toMatchObject({ name: "TypeError", message: "falhou" });
    expect(describeError(e).stack).toContain("TypeError: falhou");
  });

  it("Error sem pilha", () => {
    const e = new Error("sem pilha");
    e.stack = undefined;
    expect(describeError(e)).toEqual({ name: "Error", message: "sem pilha", stack: null });
  });

  it("aceita valor que não é Error", () => {
    expect(describeError("texto")).toEqual({ name: "Error", message: "texto", stack: null });
    expect(describeError({ x: 1 })).toEqual({ name: "Error", message: "[object Object]", stack: null });
    expect(describeError(undefined)).toEqual({ name: "Error", message: "undefined", stack: null });
  });

  it("guarda o digest do React quando existe (e só se for texto)", () => {
    const e = Object.assign(new Error("x"), { digest: "123" });
    expect(describeError(e).digest).toBe("123");
    expect(describeError(Object.assign(new Error("x"), { digest: 1 }))).not.toHaveProperty("digest");
  });
});

describe("cleanReport (spec 027, US3)", () => {
  it("limpa mensagem, pilha e tela", () => {
    const r = cleanReport({
      kind: "browser",
      screen: "/c/SEGREDO123?email=a@b.com",
      restaurantId: "r1",
      name: "Error",
      message: 'cliente ana@x.com digitou "R$ 10,00"',
      stack: "Error: x\n    at https://site.com/c/SEGREDO123:1:2",
    });
    expect(r).toEqual({
      kind: "browser",
      screen: "/c/[code]",
      restaurantId: "r1",
      name: "Error",
      message: "cliente [e-mail] digitou [valor]",
      stack: "Error: x\n    at https://site.com/c/[code]:1:2",
      test: false,
    });
  });

  it("mantém o padrão da rota que o Next manda", () => {
    expect(
      cleanReport({
        kind: "render",
        screen: "/c/[code]",
        restaurantId: null,
        name: "E",
        message: "m",
        stack: null,
      }).screen,
    ).toBe("/c/[code]");
  });

  it("nome esquisito vira Error", () => {
    expect(
      cleanReport({
        kind: "route",
        screen: "/",
        restaurantId: null,
        name: "a@b.com",
        message: "",
        stack: null,
      }).name,
    ).toBe("Error");
  });

  it("marca o erro de teste do gerente", () => {
    const e = describeError(new MonitoringTestError());
    expect(isTestError(e)).toBe(true);
    expect(
      cleanReport({ kind: "action", screen: "/equipe/monitoramento", restaurantId: "r", ...e }).test,
    ).toBe(true);
    expect(isTestError(describeError(new Error("outro")))).toBe(false);
  });
});

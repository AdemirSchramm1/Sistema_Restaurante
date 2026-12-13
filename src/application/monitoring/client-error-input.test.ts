import { describe, expect, it } from "vitest";
import { CLIENT_ERROR_MAX_BYTES, readClientError } from "./client-error-input";

describe("aviso de erro do navegador (spec 027, R5)", () => {
  const good = {
    name: "TypeError",
    message: "x is undefined",
    stack: "TypeError: x\n at a",
    path: "/cardapio",
  };

  it("aceita o formato do ouvinte", () => {
    expect(readClientError(JSON.stringify(good))).toEqual(good);
    expect(readClientError(JSON.stringify({ ...good, stack: null }))).toEqual({ ...good, stack: null });
  });

  it("recusa corpo grande, JSON quebrado, campo a mais ou faltando", () => {
    expect(readClientError("x".repeat(CLIENT_ERROR_MAX_BYTES + 1))).toBeNull();
    expect(readClientError("{")).toBeNull();
    expect(readClientError(JSON.stringify({ ...good, cookie: "a" }))).toBeNull();
    expect(readClientError(JSON.stringify({ message: "x" }))).toBeNull();
    expect(readClientError(JSON.stringify({ ...good, message: "m".repeat(2001) }))).toBeNull();
    expect(readClientError("")).toBeNull();
  });

  it("8 KB contados em bytes, não em letras", () => {
    expect(CLIENT_ERROR_MAX_BYTES).toBe(8192);
    const accents = JSON.stringify({ ...good, stack: "é".repeat(3000) });
    expect(accents.length).toBeLessThan(CLIENT_ERROR_MAX_BYTES);
    expect(readClientError(accents)).toEqual({ ...good, stack: "é".repeat(3000) });
    expect(readClientError(JSON.stringify({ ...good, stack: "é".repeat(4100) }))).toBeNull();
  });
});

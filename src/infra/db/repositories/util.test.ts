import { describe, expect, it } from "vitest";
import { isUniqueViolation } from "./util";

/** O erro do PostgreSQL chega embrulhado (Drizzle, Better Auth): procura o código em até 4 níveis. */
describe("isUniqueViolation", () => {
  const unique = { code: "23505", constraint: "items_code" };

  it("acha o 23505 no erro ou em até 3 causas abaixo, com ou sem a restrição pedida", () => {
    expect(isUniqueViolation(unique)).toBe(true);
    expect(isUniqueViolation({ cause: { cause: { cause: unique } } }, "items_code")).toBe(true);
    expect(isUniqueViolation(unique, "outra")).toBe(false);
  });

  it("não acha em outro código, em erro sem código do PostgreSQL nem fundo demais", () => {
    expect(isUniqueViolation({ code: "23503" })).toBe(false);
    expect(isUniqueViolation(new Error("rede"))).toBe(false);
    expect(isUniqueViolation({ code: "ERR_X1", cause: undefined })).toBe(false);
    expect(isUniqueViolation({ cause: { cause: { cause: { cause: unique } } } })).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
  });
});

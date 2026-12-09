import { describe, expect, it } from "vitest";
import { APIError } from "better-auth/api";
import { authErrorCode } from "./auth-errors";

/**
 * Spec 023, US5: no build do Next, a rota /api/auth e as ações de servidor podem carregar cópias
 * diferentes do better-auth. Se a primeira requisição da instância era /api/auth, o `instanceof
 * APIError` das ações dava falso e toda senha errada virava erro 500.
 */
describe("erros do Better Auth (spec 023, US5)", () => {
  it("reconhece o erro da própria cópia do módulo", () => {
    const e = new APIError("UNAUTHORIZED", { message: "Invalid", code: "INVALID_EMAIL_OR_PASSWORD" });
    expect(authErrorCode(e)).toBe("INVALID_EMAIL_OR_PASSWORD");
  });

  it("reconhece o erro de outra cópia do módulo (mesmo nome, outra classe)", () => {
    class OtherCopyAPIError extends Error {
      override name = "APIError";
      body = { code: "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL" };
    }
    const e = new OtherCopyAPIError("x");
    expect(e instanceof APIError).toBe(false);
    expect(authErrorCode(e)).toBe("USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL");
  });

  it("erro do Better Auth sem código vira texto vazio; outro erro qualquer não é do Better Auth", () => {
    const noCode = new Error("x");
    noCode.name = "APIError";
    expect(authErrorCode(noCode)).toBe("");
    expect(authErrorCode(new Error("banco caiu"))).toBeNull();
    expect(authErrorCode("texto")).toBeNull();
  });
});

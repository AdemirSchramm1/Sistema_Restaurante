import { isAPIError } from "better-auth/api";

/**
 * Código de um erro do Better Auth (`""` se ele não tiver código), ou `null` se o erro for outro.
 * Usa `isAPIError`, que olha o nome do erro: no build do Next, a rota /api/auth e as ações podem
 * carregar cópias diferentes do módulo, e `instanceof APIError` falha entre elas (spec 023, US5).
 */
export function authErrorCode(e: unknown): string | null {
  if (!isAPIError(e)) return null;
  const body = (e as { body?: { code?: unknown } }).body;
  return typeof body?.code === "string" ? body.code : "";
}

import type { Deps } from "../ports";
import { ATTEMPT_LIMITS, attemptKey, type AttemptLimitName } from "@/domain/access/attempt-limits";
import { err, ok, type ErrorCode, type Result } from "@/domain/shared/result";

/**
 * Limites das telas públicas (spec 023). As telas chamam o Better Auth por `auth.api.*`, que não passa
 * pelo limitador dele; o freio fica aqui, com a contagem no PostgreSQL (`deps.attempts`).
 */

const tooMany = (retryAfterSeconds: number) => err("TOO_MANY_ATTEMPTS", undefined, { retryAfterSeconds });

async function consume(deps: Deps, limit: AttemptLimitName, subject: string | null) {
  const key = attemptKey(limit, subject);
  return { key, ...(await deps.attempts.consume(key, ATTEMPT_LIMITS[limit])) };
}

/**
 * Entrar (US1): conta antes de testar a senha (rajada paralela não passa do limite) e, se a senha
 * estiver certa, devolve a vez do IP e zera o e-mail. Na prática só a senha errada conta. A resposta
 * de espera é a mesma para e-mail com e sem conta.
 */
export async function guardSignIn(
  deps: Deps,
  input: { email: string; ip: string | null },
  tryLogin: () => Promise<boolean>,
): Promise<Result<null>> {
  const byIp = await consume(deps, "signInByIp", input.ip);
  if (!byIp.allowed) return tooMany(byIp.retryAfterSeconds);
  const byEmail = await consume(deps, "signInByEmail", input.email);
  if (!byEmail.allowed) {
    await deps.attempts.release(byIp.key);
    return tooMany(byEmail.retryAfterSeconds);
  }
  if (!(await tryLogin())) return err("INVALID_CREDENTIALS");
  await deps.attempts.release(byIp.key);
  await deps.attempts.reset(byEmail.key);
  return ok(null);
}

/**
 * Esqueci a senha (US2): o IP que passa do limite recebe a mensagem de espera; o destinatário que
 * passa do limite não recebe e-mail, e a tela responde igual ("Se o e-mail estiver cadastrado…").
 */
export async function guardPasswordResetRequest(
  deps: Deps,
  input: { email: string; ip: string | null },
  send: () => Promise<void>,
): Promise<Result<null>> {
  const byIp = await consume(deps, "resetRequestByIp", input.ip);
  if (!byIp.allowed) return tooMany(byIp.retryAfterSeconds);
  const byRecipient = await consume(deps, "resetRequestByRecipient", input.email);
  if (byRecipient.allowed) await send();
  return ok(null);
}

/**
 * Limite só por IP (redefinir senha, criar conta, aceitar convite). `refundWhen`: códigos de erro que
 * devolvem a vez (erro de digitação no cadastro não conta).
 */
export async function guardByIp<T>(
  deps: Deps,
  limit: "resetByIp" | "signUpByIp" | "invitationAcceptByIp",
  ip: string | null,
  action: () => Promise<Result<T>>,
  opts: { refundWhen?: readonly ErrorCode[] } = {},
): Promise<Result<T>> {
  const byIp = await consume(deps, limit, ip);
  if (!byIp.allowed) return tooMany(byIp.retryAfterSeconds);
  const r = await action();
  if (!r.ok && opts.refundWhen?.includes(r.error.code)) await deps.attempts.release(byIp.key);
  return r;
}

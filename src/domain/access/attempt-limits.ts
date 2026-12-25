/** Um limite de tentativas: no máximo `max` dentro de uma janela fixa de `windowSeconds`. */
export type AttemptRule = { windowSeconds: number; max: number };

const MINUTE = 60;
const HOUR = 60 * MINUTE;

/**
 * Limites das telas públicas (spec 023, FR-001). Entrar conta só senha errada; esqueci a senha por
 * destinatário não avisa quando estoura (a tela responde igual, sem mandar e-mail).
 */
export const ATTEMPT_LIMITS = {
  signInByEmail: { windowSeconds: 15 * MINUTE, max: 10 },
  signInByIp: { windowSeconds: 5 * MINUTE, max: 10 },
  resetRequestByRecipient: { windowSeconds: HOUR, max: 3 },
  resetRequestByIp: { windowSeconds: HOUR, max: 5 },
  resetByIp: { windowSeconds: 10 * MINUTE, max: 10 },
  signUpByIp: { windowSeconds: HOUR, max: 5 },
  invitationAcceptByIp: { windowSeconds: 10 * MINUTE, max: 20 },
  /** Avisos de erro do navegador para `/api/erros` (spec 027, US2.4): protege a cota do Sentry. */
  clientErrorByIp: { windowSeconds: 5 * MINUTE, max: 30 },
} as const satisfies Record<string, AttemptRule>;

export type AttemptLimitName = keyof typeof ATTEMPT_LIMITS;

const UNKNOWN_IP = "desconhecido";

/**
 * Chave da contagem (FR-003): o nome do limite e o sujeito. E-mail em minúsculas e sem espaços;
 * sem IP, todos dividem a chave "desconhecido".
 */
export function attemptKey(limit: AttemptLimitName, subject: string | null): string {
  const s = (subject ?? "").trim().toLowerCase();
  return `${limit}:${s || UNKNOWN_IP}`;
}

/** Minutos da mensagem de espera (FR-002): arredonda para cima, mínimo 1. */
export function waitMinutes(retryAfterSeconds: number): number {
  return Math.max(1, Math.ceil(retryAfterSeconds / MINUTE));
}

export type AttemptVerdict = { allowed: boolean; retryAfterSeconds: number };

/** Várias chaves (spec 028): passa se todas passaram; recusada, espera o fim da janela mais longa entre as recusadas. */
export function verdictOf(verdicts: readonly AttemptVerdict[]): AttemptVerdict {
  const refused = verdicts.filter((v) => !v.allowed);
  if (refused.length === 0) return { allowed: true, retryAfterSeconds: 0 };
  return { allowed: false, retryAfterSeconds: Math.max(...refused.map((v) => v.retryAfterSeconds)) };
}

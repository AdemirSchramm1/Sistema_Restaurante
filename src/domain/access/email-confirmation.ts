/** Confirmação do e-mail do dono no cadastro (spec 025, ADR 0008). */

/** No máximo 5 e-mails de confirmação por endereço na janela (US3). */
export const EMAIL_CONFIRMATION_LIMIT = 5;
export const EMAIL_CONFIRMATION_WINDOW_DAYS = 30;
/** Validade do link de confirmação. */
export const EMAIL_CONFIRMATION_LINK_HOURS = 24;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Início da janela do limite: 30 dias corridos antes de `now`. */
export function emailConfirmationWindowStart(now: Date): Date {
  return new Date(now.getTime() - EMAIL_CONFIRMATION_WINDOW_DAYS * DAY_MS);
}

/** Pode mandar mais um, dado quantos já saíram na janela. */
export function canSendEmailConfirmation(sentInWindow: number): boolean {
  return sentInWindow < EMAIL_CONFIRMATION_LIMIT;
}

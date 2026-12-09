import type { Deps, MailMessage } from "../ports";
import { normalizeEmail } from "@/domain/access/invitation";
import { EMAIL_CONFIRMATION_LINK_HOURS, canSendEmailConfirmation } from "@/domain/access/email-confirmation";
import { err, ok, type Result } from "@/domain/shared/result";

/** Texto do e-mail de confirmação (pt-BR, spec 025). */
export function emailConfirmationMessage(input: { to: string; name: string; url: string }): MailMessage {
  return {
    to: input.to,
    subject: "Confirme seu e-mail",
    text: [
      `Olá, ${input.name}.`,
      ``,
      `Para confirmar seu e-mail e entrar no OrderMenu, abra o link abaixo:`,
      input.url,
      ``,
      `O link vale por ${EMAIL_CONFIRMATION_LINK_HOURS} horas. Se você não criou uma conta, ignore este e-mail.`,
    ].join("\n"),
  };
}

/**
 * Entrega o e-mail de confirmação se o endereço ainda está no limite de 5 em 30 dias (spec 025, US3).
 * Toda confirmação passa por aqui (cadastro, Reenviar, tentativa de entrar). Diz se mandou.
 */
export async function deliverEmailConfirmation(
  deps: Pick<Deps, "emailSends" | "mailer">,
  input: { to: string; name: string; url: string },
): Promise<boolean> {
  if (!(await deps.emailSends.tryRecordConfirmation(input.to))) return false;
  await deps.mailer.send(emailConfirmationMessage(input));
  return true;
}

/**
 * Botão **Reenviar e-mail** (rota pública). Responde igual para e-mail sem conta ou já confirmado; só
 * o limite tem mensagem própria.
 */
export async function resendEmailConfirmation(deps: Deps, rawEmail: string): Promise<Result<void>> {
  const email = normalizeEmail(rawEmail);
  if (!email.ok) return email;
  if (!canSendEmailConfirmation(await deps.emailSends.confirmationsInWindow(email.value)))
    return err("EMAIL_CONFIRMATION_LIMIT", "email");
  await deps.auth.sendEmailConfirmation(email.value);
  return ok(undefined);
}

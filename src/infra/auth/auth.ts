import { v7 as uuidv7 } from "uuid";
import { eq } from "drizzle-orm";
import { betterAuth, type BetterAuthPlugin } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import type { Db } from "../db/db";
import * as schema from "../db/schema";
import type { Mailer } from "@/application/ports";
import { EMAIL_CONFIRMATION_LINK_HOURS } from "@/domain/access/email-confirmation";

export const MIN_PASSWORD_LENGTH = 8;
/** Para onde o link de confirmação leva depois de confirmar (ou com `?error=`). Spec 025, R5. */
export const EMAIL_CONFIRMED_PATH = "/confirmar-email";

export type AuthConfig = {
  db: Db;
  mailer: Mailer;
  baseURL: string;
  secret: string;
  plugins?: BetterAuthPlugin[];
  /**
   * Entrega o e-mail de confirmação com o link (spec 025). Quem passa é que confere o limite de 5 em 30
   * dias: o Better Auth chama aqui no cadastro, no Reenviar e na tentativa de entrar sem confirmar.
   */
  sendEmailConfirmation: (input: { to: string; name: string; url: string }) => Promise<void>;
};

/** Better Auth com e-mail e senha e tabelas no nosso banco (ADR 0003). */
export function createAuth(cfg: AuthConfig) {
  return betterAuth({
    baseURL: cfg.baseURL,
    secret: cfg.secret,
    database: drizzleAdapter(cfg.db, {
      provider: "pg",
      schema: {
        user: schema.users,
        session: schema.sessions,
        account: schema.accounts,
        verification: schema.verifications,
      },
    }),
    // `joins`: sessão e usuário numa consulta só em toda tela e ação (spec 020, FR-003).
    advanced: { database: { generateId: () => uuidv7(), joins: true } },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      // Spec 025 (ADR 0008): só entra quem confirmou o e-mail. O convidado nasce confirmado (o
      // convite prova a caixa); o dono confirma pelo link. Com isto ligado, o cadastro não entra
      // sozinho e e-mail repetido volta como "sucesso" com usuário inventado (ver auth-service).
      requireEmailVerification: true,
      sendResetPassword: async ({ user, url }) => {
        await cfg.mailer.send({
          to: user.email,
          subject: "Redefinição de senha",
          text: `Olá, ${user.name}.\n\nPara criar uma nova senha, acesse:\n${url}\n\nSe você não pediu, ignore este e-mail.`,
        });
      },
      // O link de redefinição chegou na caixa: vale como confirmação do e-mail (spec 025, US2).
      onPasswordReset: async ({ user }) => {
        if (!user.emailVerified)
          await cfg.db.update(schema.users).set({ emailVerified: true }).where(eq(schema.users.id, user.id));
      },
    },
    emailVerification: {
      // O cadastro pede o envio pelo caso de uso: assim o aceite do convite (que também usa
      // `signUpEmail`) não manda e-mail ao convidado (spec 025, R2).
      sendOnSignUp: false,
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      expiresIn: EMAIL_CONFIRMATION_LINK_HOURS * 60 * 60,
      sendVerificationEmail: async ({ user, url }) => {
        // O link sempre volta para a página da confirmação, também quando nasce da tentativa de entrar.
        const link = new URL(url);
        link.searchParams.set("callbackURL", EMAIL_CONFIRMED_PATH);
        await cfg.sendEmailConfirmation({ to: user.email, name: user.name, url: link.toString() });
      },
    },
    plugins: cfg.plugins ?? [],
  });
}

export type Auth = ReturnType<typeof createAuth>;

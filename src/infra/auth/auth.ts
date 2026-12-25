import { v7 as uuidv7 } from "uuid";
import { eq } from "drizzle-orm";
import { betterAuth, type BetterAuthPlugin } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import type { Db } from "../db/db";
import * as schema from "../db/schema";
import type { AttemptLimiter, Mailer } from "@/application/ports";
import { EMAIL_CONFIRMATION_LINK_HOURS } from "@/domain/access/email-confirmation";

export const MIN_PASSWORD_LENGTH = 8;
/** Para onde o link de confirmação leva depois de confirmar (ou com `?error=`). Spec 025, R5. */
export const EMAIL_CONFIRMED_PATH = "/confirmar-email";
/**
 * Sessão da equipe: vale 7 dias e, no primeiro uso depois de 1 dia, ganha mais 7 (um `update
 * sessions` por dia por sessão, não por requisição). Quem usa todo dia não sai; sem uso por 7 dias,
 * entra de novo. Teste: tests/integration/access/session-renewal.test.ts.
 */
export const SESSION_EXPIRES_IN_SECONDS = 7 * 24 * 60 * 60;
export const SESSION_UPDATE_AGE_SECONDS = 24 * 60 * 60;

export type AuthConfig = {
  db: Db;
  mailer: Mailer;
  baseURL: string;
  secret: string;
  plugins?: BetterAuthPlugin[];
  /** Contagem das tentativas na rota /api/auth, no PostgreSQL (spec 023). */
  attempts: AttemptLimiter;
  /**
   * Tarefas depois da resposta (e-mail de redefinição). No servidor, o `after()` do Next; sem ele, o
   * envio é aguardado (testes).
   */
  background?: (task: Promise<unknown>) => void;
  /**
   * Entrega o e-mail de confirmação com o link (spec 025). Quem passa é que confere o limite de 5 em 30
   * dias: o Better Auth chama aqui no cadastro, no Reenviar e na tentativa de entrar sem confirmar.
   */
  sendEmailConfirmation: (input: { to: string; name: string; url: string }) => Promise<void>;
};

/**
 * Caminhos que o app usa só pelas telas (ações de servidor chamam `auth.api.*`, que não passa por
 * aqui). Fechados na rota HTTP: o cadastro por ela criava conta sem restaurante (spec 023, US4).
 */
export const DISABLED_AUTH_PATHS = [
  "/sign-up/email",
  "/sign-in/email",
  "/request-password-reset",
  "/reset-password",
  // Spec 025: o Reenviar da tela passa pelo limite por IP e por endereço; a rota HTTP ficaria só com
  // o limite por endereço. O link do e-mail (`/verify-email`) continua aberto.
  "/send-verification-email",
];

/**
 * Chave da rota /api/auth: o IP e o primeiro trecho do caminho. O link do e-mail
 * (`/reset-password/<token>`) conta junto para o mesmo IP, seja qual for o token.
 */
export function authRateLimitKey(key: string): string {
  const [ip, path = ""] = key.split("|");
  return `auth:${ip}|/${path.split("/")[1] ?? ""}`;
}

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
    advanced: {
      database: { generateId: () => uuidv7(), joins: true },
      // A Vercel sobrescreve o X-Forwarded-For com o IP do cliente; é o IP do limite.
      ipAddress: { ipAddressHeaders: ["x-forwarded-for"] },
      ...(cfg.background ? { backgroundTasks: { handler: cfg.background } } : {}),
    },
    session: { expiresIn: SESSION_EXPIRES_IN_SECONDS, updateAge: SESSION_UPDATE_AGE_SECONDS },
    disabledPaths: DISABLED_AUTH_PATHS,
    // Limite da rota /api/auth com a contagem no PostgreSQL: vale entre as instâncias (spec 023, US4).
    rateLimit: {
      enabled: true,
      window: 60,
      max: 60,
      customRules: {
        "/reset-password/*": { window: 10 * 60, max: 20 },
        // Ler a sessão pede o cookie assinado com o segredo: não há o que adivinhar. Fica de fora do
        // limite para a renovação que o casco chama ao abrir cada tela não gravar em rate_limits.
        "/get-session": false,
      },
      customStorage: {
        consume: async (key, rule) => {
          const v = await cfg.attempts.consume(authRateLimitKey(key), {
            windowSeconds: rule.window,
            max: rule.max,
          });
          return { allowed: v.allowed, retryAfter: v.allowed ? null : v.retryAfterSeconds };
        },
      },
    },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      // Spec 025 (ADR 0008): só entra quem confirmou o e-mail. O convidado nasce confirmado (o
      // convite prova a caixa); o dono confirma pelo link. Com isto ligado, o cadastro não entra
      // sozinho e e-mail repetido volta como "sucesso" com usuário inventado (ver auth-service).
      requireEmailVerification: true,
      // Quem roubou uma sessão sai quando a dona redefine a senha (spec 023, US2).
      revokeSessionsOnPasswordReset: true,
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

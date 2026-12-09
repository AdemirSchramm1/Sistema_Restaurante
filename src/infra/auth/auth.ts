import { v7 as uuidv7 } from "uuid";
import { betterAuth, type BetterAuthPlugin } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import type { Db } from "../db/db";
import * as schema from "../db/schema";
import type { AttemptLimiter, Mailer } from "@/application/ports";

export const MIN_PASSWORD_LENGTH = 8;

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
    disabledPaths: DISABLED_AUTH_PATHS,
    // Limite da rota /api/auth com a contagem no PostgreSQL: vale entre as instâncias (spec 023, US4).
    rateLimit: {
      enabled: true,
      window: 60,
      max: 60,
      customRules: { "/reset-password/*": { window: 10 * 60, max: 20 } },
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
      autoSignIn: true,
      // Quem roubou uma sessão sai quando a dona redefine a senha (spec 023, US2).
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        await cfg.mailer.send({
          to: user.email,
          subject: "Redefinição de senha",
          text: `Olá, ${user.name}.\n\nPara criar uma nova senha, acesse:\n${url}\n\nSe você não pediu, ignore este e-mail.`,
        });
      },
    },
    plugins: cfg.plugins ?? [],
  });
}

export type Auth = ReturnType<typeof createAuth>;

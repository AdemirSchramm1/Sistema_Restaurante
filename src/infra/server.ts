import "server-only";
import { after } from "next/server";
import { nextCookies } from "better-auth/next-js";
import { createDb } from "./db/db";
import { makeDeps } from "./deps";
import { MemoryMailer } from "./mailer/memory";
import { ResendMailer } from "./mailer/resend";
import { FileMailer } from "./mailer/file";
import type { ErrorReporter, Mailer } from "@/application/ports";
import { reporterFromEnv } from "./monitoring/from-env";
import { del, put } from "@vercel/blob";
import { attachDatabasePool } from "@vercel/functions";
import { photoStorageFromEnv, type ChosenPhotoStorage } from "./photos/from-env";
import { sharpProcessor } from "./photos/sharp-processor";
import { assertProductionEnv } from "./production-env";

function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Defina ${name} (veja .env.example)`);
  return v;
}

function mailer(): Mailer {
  if (process.env.MAILER === "file") return new FileMailer(env("MAIL_DIR"));
  if (process.env.MAILER === "resend") return new ResendMailer(env("RESEND_API_KEY"), env("MAIL_FROM"));
  return new MemoryMailer(true);
}

type ServerDeps = ReturnType<typeof makeDeps>;
const g = globalThis as unknown as {
  __deps?: ServerDeps;
  __photos?: ChosenPhotoStorage;
  __reporter?: ErrorReporter;
};

/** Para onde vão os erros (spec 027): Sentry com `SENTRY_DSN`, arquivo nos testes, log no resto. */
export function serverReporter(): ErrorReporter {
  return (g.__reporter ??= reporterFromEnv(process.env));
}

/** Loja de fotos do cardápio escolhida por `MENU_PHOTOS` (spec 013). */
export function serverPhotos(): ChosenPhotoStorage {
  return (g.__photos ??= photoStorageFromEnv(process.env, { put, del }));
}

/** Dependências do servidor (uma instância por processo). */
export function serverDeps(): ServerDeps {
  if (!g.__deps) assertProductionEnv(process.env);
  return (g.__deps ??= makeDeps({
    // Fora da Vercel o `attachDatabasePool` não faz nada; nela, fecha as conexões paradas antes de a
    // instância ser suspensa (docs/sistema/08-deploy.md, passo 3).
    db: createDb(env("DATABASE_URL"), 10, attachDatabasePool),
    mailer: mailer(),
    appUrl: env("BETTER_AUTH_URL"),
    authSecret: env("BETTER_AUTH_SECRET"),
    authPlugins: [nextCookies()],
    // E-mail de redefinição depois da resposta: o tempo não revela se o e-mail tem conta (spec 023).
    authBackground: (task) => after(() => task),
    photos: { processor: sharpProcessor, storage: serverPhotos().storage },
  }));
}

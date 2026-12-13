import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";
import type { ErrorReporter } from "@/application/ports";
import { sentryReporter } from "./sentry-reporter";

type Env = Record<string, string | undefined>;

/**
 * Para onde vão os erros (spec 027): Sentry quando há `SENTRY_DSN` (produção); arquivo nos testes
 * ponta a ponta (`ERROR_REPORTER=file`, `ERROR_DIR`); log do servidor no resto. Sem `SENTRY_DSN` nada
 * sai da máquina.
 */
export function reporterKind(env: Env): "sentry" | "file" | "console" {
  if (env.SENTRY_DSN) return "sentry";
  if (env.ERROR_REPORTER === "file") {
    if (!env.ERROR_DIR) throw new Error("Defina ERROR_DIR (veja .env.example)");
    return "file";
  }
  return "console";
}

export function fileReporter(dir: string): ErrorReporter {
  return {
    async report(r) {
      await mkdir(dir, { recursive: true });
      await appendFile(path.join(dir, "erros.jsonl"), `${JSON.stringify(r)}\n`);
    },
  };
}

export const consoleReporter: ErrorReporter = {
  async report(r) {
    console.error("[erro]", JSON.stringify(r));
  },
};

export function reporterFromEnv(env: Env): ErrorReporter {
  const kind = reporterKind(env);
  if (kind === "sentry") return sentryReporter;
  if (kind === "file") return fileReporter(env.ERROR_DIR!);
  return consoleReporter;
}

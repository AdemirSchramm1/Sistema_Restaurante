import type { Instrumentation } from "next";

/**
 * Monitoramento de erros no servidor (spec 027, ADR 0009). O Sentry só liga no runtime Node e com
 * `SENTRY_DSN`; sem ele (desenvolvimento, testes, CI) nada sai da máquina. Os módulos entram por
 * `import()` para o runtime Edge não carregar nada disso.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || !process.env.SENTRY_DSN) return;
  const { initSentry } = await import("@/infra/monitoring/sentry-reporter");
  initSentry({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? "development",
    release: process.env.VERCEL_GIT_COMMIT_SHA,
  });
}

/** Erro numa Server Action, numa rota ou numa tela renderizada no servidor (US1). */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { reportRequestError } = await import("@/actions/_errors");
  const { serverErrorPorts } = await import("@/actions/_error-ports");
  await reportRequestError(err, request, context, serverErrorPorts());
};

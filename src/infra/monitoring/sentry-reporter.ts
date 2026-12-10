import * as Sentry from "@sentry/nextjs";
import type { ErrorReport, ErrorReporter } from "@/application/ports";
import { scrubEvent } from "./scrub-event";

/**
 * Sentry só no servidor (spec 027, R2), sem `withSentryConfig`: nada do SDK vai para o navegador.
 * Sem rastro de navegação, sem coleta automática de dados (`dataCollection`) e sem desempenho (traces).
 */
type SentryConfig = {
  dsn: string;
  environment: string;
  release?: string;
  transport?: Sentry.NodeOptions["transport"];
};

export function sentryOptions(opts: SentryConfig): Sentry.NodeOptions {
  return {
    dsn: opts.dsn,
    environment: opts.environment,
    release: opts.release,
    // Nada que o SDK junte sozinho (o `beforeSend` apaga de novo, por garantia).
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      graphQL: { document: false, variables: false },
      genAI: { inputs: false, outputs: false },
      mcp: { inputs: false, outputs: false },
      databaseQueryData: false,
      queues: false,
      stackFrameVariables: false,
      frameContextLines: 0,
    },
    maxBreadcrumbs: 0,
    beforeBreadcrumb: () => null,
    tracesSampleRate: 0,
    beforeSend: scrubEvent,
    ...(opts.transport ? { transport: opts.transport } : {}),
  };
}

export function initSentry(opts: SentryConfig) {
  Sentry.init(sentryOptions(opts));
}

/** Um `Error` com a mensagem e a pilha já limpas: o SDK lê a pilha e agrupa os problemas. */
function asError(r: ErrorReport): Error {
  const e = new Error(r.message);
  e.name = r.name;
  e.stack = r.stack ?? `${r.name}: ${r.message}`;
  return e;
}

export const sentryReporter: ErrorReporter = {
  async report(r) {
    Sentry.withScope((scope) => {
      scope.setTags({
        restaurante: r.restaurantId ?? "desconhecido",
        tela: r.screen,
        tipo: r.kind,
        teste: r.test ? "sim" : "não",
      });
      Sentry.captureException(asError(r));
    });
    // A função da Vercel congela depois da resposta: espera o envio (até 2 s).
    await Sentry.flush(2000);
  },
};

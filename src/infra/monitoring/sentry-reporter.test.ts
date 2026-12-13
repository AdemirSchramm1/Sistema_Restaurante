import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as Sentry from "@sentry/nextjs";
import { initSentry, sentryOptions, sentryReporter } from "./sentry-reporter";

/**
 * O caminho de verdade até o Sentry (spec 027, US1), com um transporte falso no lugar da rede: o
 * evento sai com as tags, sem cabeçalho nem usuário.
 */
const sent: unknown[] = [];

beforeAll(() => {
  initSentry({
    dsn: "https://chave@o1.ingest.de.sentry.io/2",
    environment: "teste",
    release: "abc123",
    transport: (options) =>
      Sentry.createTransport(options, async (request) => {
        const lines = String(request.body).split("\n");
        for (const line of lines.slice(1)) if (line.includes('"event_id"')) sent.push(JSON.parse(line));
        return { statusCode: 200 };
      }),
  });
});
afterAll(async () => {
  await Sentry.close();
});

describe("sentryReporter", () => {
  it("opções: sem transporte trocado usa a rede; nenhum breadcrumb passa", () => {
    const o = sentryOptions({ dsn: "https://chave@o1.ingest.de.sentry.io/2", environment: "production" });
    expect(o).not.toHaveProperty("transport");
    expect(o.beforeBreadcrumb!({ message: "ana@x.com" }, undefined)).toBeNull();
  });

  it("liga sem coleta automática de dados, sem breadcrumbs e sem traces", () => {
    const o = Sentry.getClient()!.getOptions() as unknown as Record<string, unknown>;
    expect(o.maxBreadcrumbs).toBe(0);
    expect(o.tracesSampleRate).toBe(0);
    expect(o.dataCollection).toMatchObject({
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      stackFrameVariables: false,
      frameContextLines: 0,
    });
  });

  it("manda o erro limpo com restaurante, tela, tipo e versão", async () => {
    await sentryReporter.report({
      kind: "action",
      screen: "/equipe/monitoramento",
      restaurantId: "r1",
      name: "MonitoringTestError",
      message: "Erro de teste do monitoramento",
      stack: "MonitoringTestError: Erro de teste do monitoramento\n    at run (/var/task/x.js:1:2)",
      test: true,
    });
    const e = sent.at(-1) as Record<string, unknown> & {
      tags: Record<string, string>;
      exception: { values: { type: string; value: string; stacktrace?: { frames: unknown[] } }[] };
    };
    expect(e.tags).toMatchObject({
      restaurante: "r1",
      tela: "/equipe/monitoramento",
      tipo: "action",
      teste: "sim",
    });
    expect(e.environment).toBe("teste");
    expect(e.release).toBe("abc123");
    expect(e.exception.values[0]).toMatchObject({
      type: "MonitoringTestError",
      value: "Erro de teste do monitoramento",
    });
    expect(e.exception.values[0]!.stacktrace!.frames.length).toBeGreaterThan(0);
    expect(e.user).toBeUndefined();
    expect(e.request).toBeUndefined();
    expect(e.breadcrumbs ?? []).toEqual([]);
  });

  it("sem restaurante, a tag diz desconhecido", async () => {
    await sentryReporter.report({
      kind: "browser",
      screen: "/cardapio",
      restaurantId: null,
      name: "TypeError",
      message: "x is undefined",
      stack: null,
      test: false,
    });
    const e = sent.at(-1) as { tags: Record<string, string> };
    expect(e.tags).toMatchObject({ restaurante: "desconhecido", tipo: "browser", teste: "não" });
  });
});

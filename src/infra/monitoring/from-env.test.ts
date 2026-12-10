import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { ErrorReport } from "@/application/ports";
import { consoleReporter, fileReporter, reporterFromEnv, reporterKind } from "./from-env";
import { sentryReporter } from "./sentry-reporter";

const report: ErrorReport = {
  kind: "render",
  screen: "/caixa",
  restaurantId: "r1",
  name: "Error",
  message: "falhou",
  stack: null,
  test: false,
};

describe("reporterKind (spec 027, US1.3)", () => {
  it("Sentry só com SENTRY_DSN", () => {
    expect(reporterKind({ SENTRY_DSN: "https://x@o1.ingest.de.sentry.io/2" })).toBe("sentry");
    expect(reporterKind({ ERROR_REPORTER: "file", ERROR_DIR: "/tmp/x" })).toBe("file");
    expect(reporterKind({})).toBe("console");
    expect(reporterKind({ SENTRY_DSN: "" })).toBe("console");
  });

  it("reporterFromEnv escolhe o repórter", () => {
    expect(reporterFromEnv({ SENTRY_DSN: "https://x@o1.ingest.de.sentry.io/2" })).toBe(sentryReporter);
    expect(reporterFromEnv({})).toBe(consoleReporter);
    expect(reporterFromEnv({ ERROR_REPORTER: "file", ERROR_DIR: "/tmp/x" })).not.toBe(consoleReporter);
  });

  it("arquivo sem pasta é erro de configuração", () => {
    expect(() => reporterKind({ ERROR_REPORTER: "file" })).toThrow(/ERROR_DIR/);
  });
});

describe("repórteres sem rede", () => {
  it("arquivo: uma linha JSON por erro (testes ponta a ponta)", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "erros-"));
    const r = fileReporter(dir);
    await r.report(report);
    await r.report({ ...report, screen: "/cardapio" });
    const lines = (await readFile(path.join(dir, "erros.jsonl"), "utf8")).trim().split("\n");
    expect(lines.map((l) => JSON.parse(l).screen)).toEqual(["/caixa", "/cardapio"]);
  });

  it("console: vai para o log do servidor (desenvolvimento e logs da Vercel)", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await consoleReporter.report(report);
    expect(spy).toHaveBeenCalledWith("[erro]", JSON.stringify(report));
    spy.mockRestore();
  });
});

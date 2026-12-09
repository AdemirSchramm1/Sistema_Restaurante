import { describe, expect, it } from "vitest";
import { readdirSync } from "node:fs";
import path from "node:path";
import { focused, unitCoverage } from "../../vitest.config.mjs";

/**
 * Spec 026, FR-002: todo caso de uso e todo repositório SQL entra em algum portão de cobertura. Foi
 * assim que o acesso ficou sem medida até a 026: pasta nova sem portão passa calada.
 */

// `path.matchesGlob` existe no Node 22 (o da CI); os tipos do projeto são do Node 20.
const matchesGlob = (path as unknown as { matchesGlob(file: string, glob: string): boolean }).matchesGlob;

/** Só tipos: o v8 não tem linha para medir. */
const TYPES_ONLY = new Set(["src/application/ports.ts", "src/application/context.ts"]);

function sources(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && f.name.endsWith(".ts") && !f.name.endsWith(".test.ts"))
    .map((f) => path.relative(process.cwd(), path.join(f.parentPath, f.name)).split(path.sep).join("/"));
}

describe("portões de cobertura (spec 026)", () => {
  const gates = [...Object.values(focused), unitCoverage];
  const gated = (file: string) => gates.some((g) => g.include.some((glob) => matchesGlob(file, glob)));

  it("todo arquivo de src/application e de src/infra/db/repositories está em algum portão", () => {
    const files = [...sources("src/application"), ...sources("src/infra/db/repositories")];
    expect(files.length).toBeGreaterThan(80);
    expect(files.filter((f) => !TYPES_ONLY.has(f) && !gated(f))).toEqual([]);
  });

  it("a checagem acusa arquivo fora de todo portão", () => {
    expect(gated("src/application/billing/tabs.ts")).toBe(true);
    expect(gated("src/application/nova-pasta/caso.ts")).toBe(false);
    expect(gated("src/infra/db/repositories/novo-repository.ts")).toBe(false);
  });
});

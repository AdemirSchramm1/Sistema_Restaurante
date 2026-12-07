import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Spec 022, FR-004, e `docs/sistema/03-padroes-do-front.md`: texto vermelho pequeno é sempre o
 * vermelho escuro (`text-primary-soft-foreground`). O vermelho da marca como texto dá 4,6:1 no
 * branco e 4,3:1 no creme (abaixo de 4,5): fica só no preço em destaque e na logo. Validação da 022,
 * C1.1 (links de 14 px como "Baixar imagem" das folhas de QR estavam no vermelho da marca).
 */

const ROOT = path.resolve(import.meta.dirname, "../../..");
const RED_TEXT = /(?<![\w-])(?:[a-z-]+:)*text-primary(?![\w-])/g;

/** Onde o vermelho da marca é texto de propósito: [arquivo, quantas vezes, por quê]. */
const ALLOWED: [string, number, string][] = [
  ["src/components/layout/brand.tsx", 2, "o símbolo (SVG) e a palavra Menu da logo"],
  ["src/components/ordering/product-card.tsx", 2, "preço em destaque, 16 px semibold"],
  ["src/components/staff-ordering/table-screen.tsx", 1, "preço em destaque, 16 px semibold"],
];

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return sources(p);
    return /\.tsx$/.test(e.name) && !/\.test\.tsx$/.test(e.name) ? [p] : [];
  });
}

describe("texto vermelho pequeno usa o vermelho escuro (spec 022, FR-004)", () => {
  it("reconhece o vermelho da marca como texto, também no hover, e deixa passar os outros tokens", () => {
    const found = (s: string) => s.match(RED_TEXT) ?? [];
    expect(found("text-sm text-primary underline hover:text-primary")).toEqual([
      "text-primary",
      "hover:text-primary",
    ]);
    expect(found("text-primary-soft-foreground text-primary-foreground bg-primary")).toEqual([]);
  });

  it("app/ e src/components/ só usam o vermelho da marca como texto no preço e na logo", () => {
    const counts = new Map<string, number>();
    for (const file of [...sources(path.join(ROOT, "app")), ...sources(path.join(ROOT, "src/components"))]) {
      const code = readFileSync(file, "utf8")
        .split("\n")
        .filter((line) => !/^\s*(\*|\/\/|\/\*)/.test(line))
        .join("\n");
      const n = (code.match(RED_TEXT) ?? []).length;
      if (n > 0) counts.set(path.relative(ROOT, file), n);
    }
    expect(Object.fromEntries(counts)).toEqual(Object.fromEntries(ALLOWED.map(([f, n]) => [f, n])));
  });
});

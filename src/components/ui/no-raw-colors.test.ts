import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Spec 012, FR-005: a cor vem do tema (`bg-primary`, `text-warning-soft-foreground`…), nunca da
 * paleta crua do Tailwind (`bg-amber-100`, `text-red-800`, `text-white`). Assim o modo escuro e o
 * contraste valem para todas as telas.
 */

const ROOT = path.resolve(import.meta.dirname, "../../..");
const PALETTE =
  "red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone";
const UTILITY =
  "bg|text|border|ring|outline|fill|stroke|from|via|to|accent|caret|decoration|divide|shadow|placeholder";
const RAW = new RegExp(
  `(?<![\\w-])(?:${UTILITY})-(?:(?:${PALETTE})-\\d{2,3}|white|black)(?:/\\d{1,3})?(?![\\w-])`,
  "g",
);

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return sources(p);
    return /\.(ts|tsx)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [p] : [];
  });
}

describe("sem cor solta fora do tema (spec 012, FR-005)", () => {
  it("reconhece as classes cruas e deixa passar as do tema", () => {
    const found = (s: string) => s.match(RAW) ?? [];
    expect(found("bg-amber-100 text-red-800 hover:bg-emerald-600/90 text-white bg-black/40")).toEqual([
      "bg-amber-100",
      "text-red-800",
      "bg-emerald-600/90",
      "text-white",
      "bg-black/40",
    ]);
    expect(found("bg-primary text-warning-soft-foreground border-border text-success")).toEqual([]);
  });

  it("app/ e src/components/ usam só as cores do tema", () => {
    const offenders = [
      ...sources(path.join(ROOT, "app")),
      ...sources(path.join(ROOT, "src/components")),
    ].flatMap((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        .flatMap((line, i) =>
          (line.match(RAW) ?? []).map((c) => `${path.relative(ROOT, file)}:${i + 1} ${c}`),
        ),
    );
    expect(offenders).toEqual([]);
  });
});

/**
 * Validação da 022, C1.1: além da paleta do Tailwind, nenhuma cor escrita direto fora de
 * `app/globals.css` (hexadecimal, `rgb()`, `hsl()`, `oklch()`… e valores arbitrários como
 * `bg-[#D93A1F]`). As exceções são as de `docs/sistema/03-padroes-do-front.md`.
 */
const LITERAL = new RegExp(
  [
    String.raw`(?<![\w&/])#[0-9a-fA-F]{3,8}(?![\w-])`,
    String.raw`\b(?:rgba?|hsla?|hwb|oklch|oklab|lab|lch|color-mix)\(`,
    String.raw`-\[(?:#|color:|(?:rgba?|hsla?|oklch|oklab|color-mix)\()`,
  ].join("|"),
  "g",
);

/** Onde a cor escrita direto é de propósito: [arquivo, quantas vezes, por quê]. */
const LITERAL_ALLOWED: [string, number, string][] = [
  ["app/layout.tsx", 2, "themeColor da barra do navegador, que não aceita variável"],
  [
    "src/domain/menu/cover-overlay.ts",
    2,
    "camada preta sobre a foto da capa (spec 016, R9), com teste de contraste",
  ],
];

function allSources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return allSources(p);
    return /\.(ts|tsx|css)$/.test(e.name) &&
      !/\.test\.tsx?$/.test(e.name) &&
      p !== path.join(ROOT, "app/globals.css")
      ? [p]
      : [];
  });
}

/** Código sem as linhas de comentário (comentário pode citar a cor do manual). */
const code = (file: string) =>
  readFileSync(file, "utf8")
    .split("\n")
    .filter((line) => !/^\s*(\*|\/\/|\/\*)/.test(line))
    .join("\n");

describe("sem cor escrita direto fora do tema (validação 022, C1.1)", () => {
  it("reconhece hexadecimal, funções de cor e valores arbitrários, e deixa passar o resto", () => {
    const found = (s: string) => s.match(LITERAL) ?? [];
    expect(
      found(
        `bg-[#D93A1F] text-[rgb(0_0_0)] fill-[color:red] "#fff" color: "#1c1410ff" rgba(0,0,0,.5) oklch(1 0 0)`,
      ),
    ).toEqual(["-[#", "-[rgb(", "-[color:", "#fff", "#1c1410ff", "rgba(", "oklch("]);
    expect(
      found(
        `href="#menu-lateral" aria-controls={PANEL_ID} bg-primary text-[15px] grid-cols-[1fr_auto] &#160;`,
      ),
    ).toEqual([]);
  });

  it("app/ e src/ só têm as cores escritas direto que o documento permite", () => {
    const counts = new Map<string, number>();
    for (const file of [...allSources(path.join(ROOT, "app")), ...allSources(path.join(ROOT, "src"))]) {
      const n = (code(file).match(LITERAL) ?? []).length;
      if (n > 0) counts.set(path.relative(ROOT, file), n);
    }
    expect(Object.fromEntries(counts)).toEqual(Object.fromEntries(LITERAL_ALLOWED.map(([f, n]) => [f, n])));
  });
});

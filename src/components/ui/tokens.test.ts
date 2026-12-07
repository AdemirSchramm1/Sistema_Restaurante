import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio, luminanceOfOklch, parseOklch } from "@/lib/contrast";

/**
 * Tema da spec 012 (FR-001, FR-002): toda cor de texto do tema tem contraste de pelo menos 4,5:1
 * com o fundo onde aparece, no modo claro e no escuro (WCAG AA). Borda de campo, anel de foco e
 * barra de gráfico precisam de 3:1 com o fundo para serem vistos (WCAG 1.4.11).
 */

const css = readFileSync(path.resolve(import.meta.dirname, "../../../app/globals.css"), "utf8");

/** Variáveis `--nome: oklch(...)` de um bloco `:root { ... }`. */
function tokens(block: string): Map<string, string> {
  return new Map([...block.matchAll(/--([\w-]+):\s*(oklch\([^)]*\))\s*;/g)].map((m) => [m[1]!, m[2]!]));
}

function rootBlock(source: string): string {
  const m = /:root\s*\{([^}]*)\}/.exec(source);
  if (!m) throw new Error("bloco :root não encontrado");
  return m[1]!;
}

const light = tokens(rootBlock(css));
const darkMedia = /@media \(prefers-color-scheme: dark\)\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
const dark = tokens(rootBlock(darkMedia));

/** [texto, fundo]: cada par que aparece junto na tela. */
const PAIRS: [string, string][] = [
  ["foreground", "background"],
  ["foreground", "card"],
  ["foreground", "muted"],
  ["muted-foreground", "background"],
  ["muted-foreground", "card"],
  ["muted-foreground", "muted"],
  ["primary", "background"],
  ["primary", "card"],
  ["primary-foreground", "primary"],
  ["primary-foreground", "primary-hover"],
  ["primary-soft-foreground", "primary-soft"],
  ["primary-soft-foreground", "muted"],
  ["secondary-foreground", "secondary"],
  ["destructive", "background"],
  ["destructive", "card"],
  ["destructive-foreground", "destructive"],
  ["success-foreground", "success"],
  ["success-soft-foreground", "success-soft"],
  ["warning-foreground", "warning"],
  ["warning-soft-foreground", "warning-soft"],
  ["danger-soft-foreground", "danger-soft"],
  ["info-soft-foreground", "info-soft"],
  ["sidebar-foreground", "sidebar"],
  ["sidebar-muted", "sidebar"],
  ["sidebar-foreground", "sidebar-accent"],
  ["sidebar-primary", "sidebar"],
  ["sidebar-primary", "sidebar-accent"],
  ["success-soft-foreground", "card"],
  ["warning-soft-foreground", "card"],
  ["danger-soft-foreground", "card"],
  ["info-soft-foreground", "card"],
];

/** [cor, fundo] de bordas, foco e barras: o que não é texto mas precisa ser visto. */
const NON_TEXT_PAIRS: [string, string][] = [
  ["input", "card"],
  ["input", "background"],
  ["ring", "background"],
  ["ring", "card"],
  ["chart-1", "muted"],
  ["chart-2", "muted"],
  ["chart-3", "muted"],
  ["chart-4", "muted"],
  // Marca de etapa da cozinha (bolinha na coluna creme e faixa do cartão): Recebido, Em preparo,
  // Pronto. Validação da 022, C1.1: o âmbar do manual dava 2,4:1 no cartão branco.
  ["info", "card"],
  ["info", "muted"],
  ["warning-strong", "card"],
  ["warning-strong", "muted"],
  ["success", "card"],
  ["success", "muted"],
];

function below(theme: Map<string, string>, pairs: [string, string][], min: number): string[] {
  return pairs
    .map(([text, bg]) => ({ pair: `${text} sobre ${bg}`, ratio: ratio(theme, text, bg) }))
    .filter((p) => p.ratio < min)
    .map((p) => `${p.pair}: ${p.ratio.toFixed(2)}`);
}

function ratio(theme: Map<string, string>, text: string, bg: string): number {
  const t = parseOklch(theme.get(text) ?? "");
  const b = parseOklch(theme.get(bg) ?? "");
  if (!t || !b) return 0;
  return contrastRatio(luminanceOfOklch(t), luminanceOfOklch(b));
}

describe("tema com a paleta de comida (spec 012, FR-001 e FR-002)", () => {
  it("o modo escuro redefine todas as cores do claro", () => {
    expect([...dark.keys()].sort()).toEqual([...light.keys()].sort());
  });

  for (const [name, theme] of [
    ["claro", light],
    ["escuro", dark],
  ] as const) {
    it(`modo ${name}: todo par de texto e fundo tem contraste de pelo menos 4,5:1`, () => {
      expect(below(theme, PAIRS, 4.5)).toEqual([]);
    });

    it(`modo ${name}: borda de campo, foco e barras têm contraste de pelo menos 3:1`, () => {
      expect(below(theme, NON_TEXT_PAIRS, 3)).toEqual([]);
    });
  }
});

/**
 * Manual de marca OrderMenu, versão 1 (spec 022, FR-003 e FR-004): cada token do modo claro é a cor
 * do manual. As três exceções são as cores do manual que não passam o contraste acima; a cor usada
 * no lugar está em docs/sistema/03-padroes-do-front.md.
 */
const MANUAL: Record<string, string> = {
  background: "#FFFFFF",
  card: "#FFFFFF",
  foreground: "#1C1410",
  muted: "#FFF6EC",
  "muted-foreground": "#6B574B",
  border: "#EADBCB",
  ring: "#D93A1F",
  primary: "#D93A1F",
  "primary-foreground": "#FFFFFF",
  "primary-hover": "#B02E17",
  "primary-soft": "#FCE3DA",
  "primary-soft-foreground": "#B02E17",
  secondary: "#EADBCB",
  "secondary-foreground": "#1C1410",
  destructive: "#9B1C2C",
  "destructive-foreground": "#FFFFFF",
  "danger-soft-foreground": "#9B1C2C",
  "success-foreground": "#FFFFFF",
  warning: "#E09B12",
  "warning-foreground": "#1C1410",
  info: "#2563EB",
  sidebar: "#FFFFFF",
  "sidebar-foreground": "#1C1410",
  "sidebar-muted": "#6B574B",
  "sidebar-accent": "#FCE3DA",
  "sidebar-primary": "#B02E17",
  "sidebar-border": "#EADBCB",
  "chart-1": "#D93A1F",
  "chart-4": "#2563EB",
};

/** Cor do manual trocada por contraste: [token, cor do manual, cor usada]. */
const EXCEPTIONS: [string, string, string][] = [
  ["success", "#1E8E4E", "#1B8548"],
  ["chart-3", "#1E8E4E", "#1B8548"],
  ["input", "#EADBCB", "#9C887C"],
  ["chart-2", "#E09B12", "#B87A0A"],
  ["warning-strong", "#E09B12", "#B87A0A"],
];

/** Hexadecimal → OKLCH (Björn Ottosson), para comparar com as variáveis do tema. */
function oklchOfHex(hex: string): { l: number; c: number; h: number } {
  const n = Number.parseInt(hex.slice(1), 16);
  const lin = (v: number) => {
    const x = v / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(lin) as [number, number, number];
  const l_ = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m_ = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s_ = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const l = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
  const a = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
  const bb = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;
  return { l, c: Math.hypot(a, bb), h: ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360 };
}

/** O token é a cor (L e C com 0,002 de folga; o matiz só conta quando a cor não é neutra). */
function differs(token: string, hex: string): string | null {
  const t = parseOklch(light.get(token) ?? "");
  const want = oklchOfHex(hex);
  if (!t) return `${token}: ausente`;
  const hueOff = want.c > 0.01 && Math.abs(((t.h - want.h + 540) % 360) - 180) > 0.5;
  if (Math.abs(t.l - want.l) > 0.002 || Math.abs(t.c - want.c) > 0.002 || hueOff)
    return `${token}: ${light.get(token)} não é ${hex}`;
  return null;
}

describe("tema segue o manual de marca OrderMenu (spec 022)", () => {
  it("cada token do modo claro é a cor do manual", () => {
    expect(
      Object.entries(MANUAL)
        .map(([token, hex]) => differs(token, hex))
        .filter(Boolean),
    ).toEqual([]);
  });

  it("as exceções usam a cor trocada, e a do manual de fato não passaria no contraste", () => {
    expect(EXCEPTIONS.map(([token, , used]) => differs(token, used)).filter(Boolean)).toEqual([]);
    const lum = (hex: string) => luminanceOfOklch(oklchOfHex(hex));
    expect(contrastRatio(lum("#FFFFFF"), lum("#1E8E4E"))).toBeLessThan(4.5);
    expect(contrastRatio(lum("#FFFFFF"), lum("#EADBCB"))).toBeLessThan(3);
    expect(contrastRatio(lum("#FFF6EC"), lum("#E09B12"))).toBeLessThan(3);
    expect(contrastRatio(lum("#FFFFFF"), lum("#E09B12"))).toBeLessThan(3);
  });

  it("títulos em Space Grotesk; canto de 10 px em botões e campos e de 16 px em cartões", () => {
    expect(css).toMatch(/--font-display:\s*var\(--font-space-grotesk\)/);
    expect(css).toMatch(/--radius-lg:\s*0\.625rem/);
    expect(css).toMatch(/--radius-xl:\s*1rem/);
  });
});

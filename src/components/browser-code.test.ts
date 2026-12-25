import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * Validação da 021 (B8.1): o JavaScript que o navegador baixa. Este teste segue os `import` a partir
 * de cada arquivo `"use client"`, como o empacotador, e confere duas regras
 * (docs/sistema/04-desempenho.md, regra 13):
 *
 * - O catálogo inteiro de mensagens de erro (`error-messages.ts`, uns 16 kB) fica no servidor. Ele
 *   ia para o navegador porque componentes de cliente importavam `messageFor`, e o empacotador não
 *   separa um módulo por export: quem importa uma mensagem leva todas. O componente de cliente leva
 *   só as mensagens da área dele (`forms/messages/`) ou recebe do servidor a mensagem pronta.
 * - Componente que só algumas telas mostram chega por `onDemand` (`ui/on-demand.ts`), não por
 *   `next/dynamic`: o código do `next/dynamic` (uns 4,5 kB) vai para toda tela que importa o
 *   arquivo, mesmo a que nunca mostra o componente, como o Caixa no modo Conta por mesa.
 */

const ROOT = path.resolve(import.meta.dirname, "../..");
const CATALOG = "src/components/forms/error-messages.ts";

const posix = (p: string) => p.split(path.sep).join("/");

function sources(dir: string): string[] {
  return readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) return sources(rel);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [rel] : [];
  });
}

const parsed = new Map<string, ts.SourceFile>();
function parse(file: string) {
  let src = parsed.get(file);
  if (!src) {
    const text = readFileSync(path.join(ROOT, file), "utf8");
    const kind = file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
    src = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
    parsed.set(file, src);
  }
  return src;
}

/** `"use client"` ou `"use server"` no começo do arquivo. */
function directives(file: string): string[] {
  const out: string[] = [];
  for (const s of parse(file).statements) {
    if (!ts.isExpressionStatement(s) || !ts.isStringLiteral(s.expression)) break;
    out.push(s.expression.text);
  }
  return out;
}

/**
 * O que o arquivo carrega quando roda: `import`, `export … from` e `import()`. Os só de tipo
 * (`import type`, `import { type X }`) somem na compilação e não contam.
 */
function runtimeImports(file: string): string[] {
  const specs: string[] = [];
  const onlyTypes = (els: readonly { isTypeOnly: boolean }[] | null) =>
    !!els && els.length > 0 && els.every((e) => e.isTypeOnly);
  const visit = (n: ts.Node) => {
    if (ts.isImportDeclaration(n) && ts.isStringLiteral(n.moduleSpecifier)) {
      const c = n.importClause;
      const named = c?.namedBindings && ts.isNamedImports(c.namedBindings) ? c.namedBindings.elements : null;
      if (!c || !(c.isTypeOnly || (!c.name && onlyTypes(named)))) specs.push(n.moduleSpecifier.text);
    } else if (ts.isExportDeclaration(n) && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier)) {
      const named = n.exportClause && ts.isNamedExports(n.exportClause) ? n.exportClause.elements : null;
      if (!n.isTypeOnly && !onlyTypes(named)) specs.push(n.moduleSpecifier.text);
    } else if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const [arg] = n.arguments;
      if (arg && ts.isStringLiteralLike(arg)) specs.push(arg.text);
    }
    ts.forEachChild(n, visit);
  };
  visit(parse(file));
  return specs;
}

/** Arquivo do app que o `import` abre; pacotes (`react`, `next/…`) ficam de fora. */
function resolve(from: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = path.join(ROOT, "src", spec.slice(2));
  else if (spec.startsWith(".")) base = path.resolve(path.dirname(path.join(ROOT, from)), spec);
  else return null;
  for (const c of [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    path.join(base, "index.ts"),
    path.join(base, "index.tsx"),
  ])
    if (/\.tsx?$/.test(c) && existsSync(c) && statSync(c).isFile()) return posix(path.relative(ROOT, c));
  return null;
}

const ENTRIES = [...sources("app"), ...sources("src"), "instrumentation-client.ts"].filter(
  (f) => f === "instrumentation-client.ts" || directives(f).includes("use client"),
);

/**
 * Tudo o que o navegador pode baixar, com quem trouxe cada arquivo. Numa Server Action
 * (`"use server"`) o caminho para: o navegador só recebe a referência dela.
 */
function browserGraph() {
  const from = new Map<string, string | null>(ENTRIES.map((e) => [e, null]));
  const queue = [...ENTRIES];
  for (let file = queue.shift(); file; file = queue.shift()) {
    if (directives(file).includes("use server")) continue;
    for (const spec of runtimeImports(file)) {
      const dep = resolve(file, spec);
      if (dep && !from.has(dep)) {
        from.set(dep, file);
        queue.push(dep);
      }
    }
  }
  return from;
}

function chain(from: Map<string, string | null>, file: string) {
  const out = [file];
  for (let p = from.get(file); p; p = from.get(p)) out.unshift(p);
  return out.join(" → ");
}

describe("o código que vai ao navegador (validação da 021, B8.1)", () => {
  const graph = browserGraph();

  it("segue os import como o empacotador: estáticos, dinâmicos e com @/; não segue os só de tipo", () => {
    expect(ENTRIES).toContain("src/components/qr-reader/lazy-qr-reader.tsx");
    // `import()` do leitor de QR code e `@/domain/...` dele.
    expect(graph.has("src/components/qr-reader/qr-reader.tsx")).toBe(true);
    expect(graph.has("src/domain/ordering/tab-card.ts")).toBe(true);
    // `import type { ActionState } from "@/actions/_session"` não leva o arquivo do servidor.
    expect(graph.has("src/actions/_session.ts")).toBe(false);
    // A Server Action chega como referência; o que ela importa fica no servidor.
    expect(graph.has("src/actions/auth.ts")).toBe(true);
    expect([...graph.keys()].filter((f) => f.startsWith("src/infra/"))).toEqual([]);
  });

  it("nenhum arquivo do navegador importa o catálogo inteiro", () => {
    const importers = [...graph.keys()].filter(
      (f) =>
        !directives(f).includes("use server") && runtimeImports(f).some((s) => resolve(f, s) === CATALOG),
    );
    expect(importers.map((f) => chain(graph, f))).toEqual([]);
  });

  it("nenhum arquivo do navegador usa next/dynamic: o componente que só algumas telas mostram usa onDemand", () => {
    const users = [...graph.keys()].filter((f) => runtimeImports(f).includes("next/dynamic"));
    expect(users.map((f) => chain(graph, f))).toEqual([]);
  });

  it("a lista de contas abertas do Caixa vem desenhada do servidor nos dois modos: no modo Comanda, o Ler comanda só escolhe quais mostrar", () => {
    const list = "src/components/billing/open-tabs.tsx";
    expect(graph.has(list) ? chain(graph, list) : null).toBeNull();
  });

  it("o aviso de modo Comanda sem comandas vem desenhado do servidor: o navegador só o esconde na tela Comandas", () => {
    // No casco, ele iria para todas as telas, nos dois modos; por import(), levaria o onDemand junto.
    const banner = "src/components/tab-cards/no-cards-banner.tsx";
    expect(graph.has(banner) ? chain(graph, banner) : null).toBeNull();
  });
});

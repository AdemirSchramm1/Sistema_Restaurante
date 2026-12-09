import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

/**
 * Validação de permissões (2026-11-29, item 4): a permissão é conferida no servidor, não só
 * escondendo o botão. Estes testes leem o código e falham quando alguém cria uma Server Action sem
 * sessão ou um caso de uso sem `authorize`, para a próxima feature não esquecer a checagem.
 */

const ROOT = path.resolve(import.meta.dirname, "..", "..");

function sourceFiles(dir: string): string[] {
  return readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
    const rel = path.join(dir, e.name);
    if (e.isDirectory()) return sourceFiles(rel);
    return e.name.endsWith(".ts") && !e.name.endsWith(".test.ts") ? [rel] : [];
  });
}

type Fn = { file: string; name: string; params: string; body: string };

/** Funções exportadas (`export function`, `export async function`, `export const x = () =>`). */
function exportedFunctions(file: string): { fns: Fn[]; locals: Map<string, string>; text: string } {
  const text = readFileSync(path.join(ROOT, file), "utf8");
  const src = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const fns: Fn[] = [];
  const locals = new Map<string, string>();
  const exported = (n: ts.Node) =>
    ts.canHaveModifiers(n) && (ts.getModifiers(n) ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
  for (const n of src.statements) {
    if (ts.isFunctionDeclaration(n) && n.name && n.body) {
      const fn = {
        file,
        name: n.name.text,
        params: n.parameters.map((p) => p.getText()).join(", "),
        body: n.body.getText(),
      };
      if (exported(n)) fns.push(fn);
      else locals.set(fn.name, fn.body);
    }
    if (ts.isVariableStatement(n))
      for (const d of n.declarationList.declarations) {
        const init = d.initializer;
        if (!init || !(ts.isArrowFunction(init) || ts.isFunctionExpression(init))) continue;
        const fn = {
          file,
          name: d.name.getText(),
          params: init.parameters.map((p) => p.getText()).join(", "),
          body: init.body.getText(),
        };
        if (exported(n)) fns.push(fn);
        else locals.set(fn.name, fn.body);
      }
  }
  return { fns, locals, text };
}

const calls = (body: string, names: readonly string[]) =>
  names.some((n) => new RegExp(`\\b${n}\\(`).test(body));

describe("Server Actions conferem a sessão no servidor", () => {
  const SESSION = ["withContext", "requireContext", "currentContext"];
  /**
   * Telas públicas: entrar, criar conta, senha, aceitar convite, o pedido pelo QR code (cookie da mesa)
   * e a atualização automática da tela, que não lê nem grava nada.
   */
  const PUBLIC = new Set([
    "src/actions/auth.ts#signUpAction",
    "src/actions/auth.ts#signInAction",
    "src/actions/auth.ts#signOutAction",
    "src/actions/auth.ts#requestPasswordResetAction",
    "src/actions/auth.ts#resetPasswordAction",
    // Spec 025: Reenviar e-mail de confirmação, antes de existir sessão (limite por endereço).
    "src/actions/auth.ts#resendEmailConfirmationAction",
    "src/actions/access.ts#acceptInvitationAction",
    "src/actions/menu.ts#submitOrderAction",
    // O tablet da mesa no modo Comanda (spec 021, US5): o caso de uso confere o cookie do tablet.
    "src/actions/menu.ts#peekTabletCardAction",
    "src/actions/menu.ts#listTabletCardOrdersAction",
    // Só pede a página aberta de novo; a página confere a sessão ou o cookie da mesa ao montar.
    "src/actions/refresh.ts#refreshScreenAction",
  ]);

  const files = sourceFiles("src/actions").filter((f) =>
    /^\s*["']use server["']/.test(readFileSync(path.join(ROOT, f), "utf8")),
  );

  it("existem arquivos de Server Action para conferir", () => {
    expect(files.length).toBeGreaterThan(10);
  });

  it("toda Server Action exportada monta o contexto da sessão (ou é uma tela pública da lista)", () => {
    const missing: string[] = [];
    for (const file of files) {
      const { fns, locals } = exportedFunctions(file);
      const viaLocal = (body: string) =>
        [...locals].some(([name, b]) => calls(body, [name]) && calls(b, SESSION));
      // Ação que só repassa para outra Server Action do projeto (ex.: preço pelo Cardápio).
      const delegates = (body: string) => /\b\w+Action\(/.test(body);
      for (const fn of fns) {
        const key = `${file}#${fn.name}`;
        if (PUBLIC.has(key)) continue;
        if (!calls(fn.body, SESSION) && !viaLocal(fn.body) && !delegates(fn.body)) missing.push(key);
      }
    }
    expect(missing).toEqual([]);
  });

  it("a lista de telas públicas não tem nome que não existe mais", () => {
    const all = new Set(files.flatMap((f) => exportedFunctions(f).fns.map((fn) => `${f}#${fn.name}`)));
    expect([...PUBLIC].filter((k) => !all.has(k))).toEqual([]);
  });
});

describe("casos de uso com usuário logado conferem a permissão", () => {
  // `withOpenTab` (spec 024, `billing/discounts.ts`) chama `authorize` com `tab.discount` antes de
  // travar a conta, como `withMenuAccess` faz com o acesso do cardápio.
  const CHECKS = ["authorize", "withMenuAccess", "move", "withOpenTab"];
  /**
   * Ajudantes que não são entrada: rodam dentro de um caso de uso que já conferiu a permissão (por
   * isso recebem `repos`, a transação aberta), ou só montam dados a partir do contexto.
   */
  const HELPERS = new Set([
    // A própria checagem.
    "src/application/shared.ts#authorize",
    "src/application/shared.ts#auditStamp",
    "src/application/cash/shared.ts#mayClose",
    // Casco da equipe: nome do restaurante e contadores do menu, que já olham o papel com `can`.
    "src/application/shell.ts#getShellInfo",
    // Carimbo da atualização automática (spec 020): confere com `can` a mesma ação da tela, sem
    // gravar uma tentativa negada a cada 5 s; a tela, quando abre, registra a negada.
    "src/application/screen-stamp.ts#screenStamp",
  ]);

  const fns = sourceFiles("src/application").flatMap((f) => exportedFunctions(f).fns);
  const withContext = fns.filter((fn) => /:\s*RequestContext\b/.test(fn.params));

  it("existem casos de uso para conferir", () => {
    expect(withContext.length).toBeGreaterThan(100);
  });

  it("todo caso de uso que recebe o contexto chama authorize (ou é ajudante dentro da transação)", () => {
    const missing = withContext
      .filter((fn) => !HELPERS.has(`${fn.file}#${fn.name}`))
      .filter((fn) => !/:\s*Repos\b/.test(fn.params))
      .filter((fn) => !calls(fn.body, CHECKS))
      .map((fn) => `${fn.file}#${fn.name}`);
    expect(missing).toEqual([]);
  });

  it("a lista de ajudantes não tem nome que não existe mais", () => {
    const all = new Set(fns.map((fn) => `${fn.file}#${fn.name}`));
    expect([...HELPERS].filter((k) => !all.has(k))).toEqual([]);
  });
});

describe("telas públicas de acesso passam por um limite de tentativas (spec 023)", () => {
  const GUARDS = ["guardSignIn", "guardPasswordResetRequest", "guardByIp"];
  const LIMITED = [
    "src/actions/auth.ts#signUpAction",
    "src/actions/auth.ts#signInAction",
    "src/actions/auth.ts#requestPasswordResetAction",
    "src/actions/auth.ts#resetPasswordAction",
    "src/actions/access.ts#acceptInvitationAction",
  ];

  it("cada uma chama um guarda de attempt-guard.ts", () => {
    const missing = LIMITED.filter((key) => {
      const [file, name] = key.split("#") as [string, string];
      const fn = exportedFunctions(file).fns.find((f) => f.name === name);
      return !fn || !calls(fn.body, GUARDS);
    });
    expect(missing).toEqual([]);
  });

  it("nenhuma ação usa `instanceof APIError` (falha entre cópias do módulo; use authErrorCode)", () => {
    const files = [...sourceFiles("src/actions"), ...sourceFiles("src/infra")];
    const code = (f: string) =>
      readFileSync(path.join(ROOT, f), "utf8")
        .split("\n")
        .filter((l) => !/^\s*(\*|\/\/|\/\*)/.test(l))
        .join("\n");
    expect(files.filter((f) => /instanceof\s+APIError/.test(code(f)))).toEqual([]);
  });
});

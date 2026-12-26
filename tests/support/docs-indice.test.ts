import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { checkIndex, listMarkdown } from "../../scripts/docs/conferir-indice.mjs";

/**
 * Índice da documentação (docs/README.md): todo `.md` de `docs/` aparece no índice, direto ou num
 * sub-índice (um README.md que o índice liga, como `validacao/README.md`). Link para pasta não
 * conta: cada documento tem a sua linha.
 */

function fake(files: Record<string, string>) {
  return { files: Object.keys(files), read: (f: string) => files[f] ?? "" };
}

describe("conferir o índice de docs/", () => {
  it("documento ligado no índice está indexado", () => {
    const docs = fake({
      "README.md": "- [Arquitetura](sistema/00-arquitetura.md)",
      "sistema/00-arquitetura.md": "# Arquitetura",
    });
    expect(checkIndex(docs)).toEqual({ missing: [], broken: [] });
  });

  it("documento fora do índice aparece na lista do que falta", () => {
    const docs = fake({
      "README.md": "- [Arquitetura](sistema/00-arquitetura.md)",
      "sistema/00-arquitetura.md": "",
      "sistema/05-testes-de-tela.md": "",
    });
    expect(checkIndex(docs).missing).toEqual(["sistema/05-testes-de-tela.md"]);
  });

  it("link com âncora e com ./ conta como o documento", () => {
    const docs = fake({
      "README.md": "[a](./produto/a.md#regra) e [b](produto/b.md)",
      "produto/a.md": "",
      "produto/b.md": "",
    });
    expect(checkIndex(docs).missing).toEqual([]);
  });

  it("link para a pasta não indexa os documentos dela", () => {
    const docs = fake({
      "README.md": "- [ADRs](sistema/adr/)",
      "sistema/adr/0001-orm.md": "",
    });
    expect(checkIndex(docs).missing).toEqual(["sistema/adr/0001-orm.md"]);
  });

  it("sub-índice ligado no índice indexa os documentos que ele liga, com caminho relativo a ele", () => {
    const docs = fake({
      "README.md": "- [Validações](validacao/README.md)",
      "validacao/README.md": "| [Relatório](2026-12-02-diagnostico.md) |",
      "validacao/2026-12-02-diagnostico.md": "",
      "validacao/2026-12-03-outro.md": "",
    });
    expect(checkIndex(docs).missing).toEqual(["validacao/2026-12-03-outro.md"]);
  });

  it("documento ligado só por outro documento comum não conta como indexado", () => {
    const docs = fake({
      "README.md": "- [Visão](produto/00.md)",
      "produto/00.md": "[detalhe](01.md)",
      "produto/01.md": "",
    });
    expect(checkIndex(docs).missing).toEqual(["produto/01.md"]);
  });

  it("link do índice para um .md que não existe aparece como quebrado", () => {
    const docs = fake({
      "README.md": "- [Some](sistema/99-nao-existe.md) e [fora](../specs/001/spec.md)",
    });
    expect(checkIndex(docs)).toEqual({ missing: [], broken: ["sistema/99-nao-existe.md"] });
  });

  it("o índice real de docs/ tem todos os documentos e nenhum link quebrado", () => {
    const root = path.resolve(import.meta.dirname, "../../docs");
    const files = listMarkdown(root);
    const result = checkIndex({ files, read: (f) => readFileSync(path.join(root, f), "utf8") });
    expect(result).toEqual({ missing: [], broken: [] });
  });
});

import { describe, expect, it } from "vitest";
import { scrubPath, scrubText } from "./scrub";

describe("scrubPath (spec 027, US3.1)", () => {
  it.each([
    ["/c/GA7nG3rPJ9imQT6ySsNfjDtyjY8d6WBim6L3XQMh_8M", "/c/[code]"],
    ["/cardapio/comanda/jdPVndB9H-OZ28sSC1UHwEBH9FSFHC7zJzmMykDp5so", "/cardapio/comanda/[code]"],
    ["/cardapio/qr/abc123", "/cardapio/qr/[token]"],
    ["/m/xyz-token", "/m/[token]"],
    ["/t/xyz-token/", "/t/[token]/"],
    ["/convite/abc", "/convite/[token]"],
    ["/fotos/r1/produto/foto.webp", "/fotos/[...path]"],
  ])("tira o código de %s", (path, expected) => {
    expect(scrubPath(path)).toBe(expected);
  });

  it("troca UUID por [id]", () => {
    expect(scrubPath("/pedidos/lancar/01a25d5c-d134-7022-8b8e-359f360fd8de")).toBe("/pedidos/lancar/[id]");
  });

  it("corta a parte depois do ? e do #", () => {
    expect(scrubPath("/redefinir-senha?token=segredo&email=a@b.com")).toBe("/redefinir-senha");
    expect(scrubPath("/caixa#topo")).toBe("/caixa");
  });

  it("aceita URL completa e devolve só o caminho limpo", () => {
    expect(scrubPath("https://ordermenu.com.br/c/SEGREDO123?x=1")).toBe("/c/[code]");
  });

  it("só troca o segmento quando ele existe; /fotos tira o caminho inteiro", () => {
    expect(scrubPath("/c")).toBe("/c");
    expect(scrubPath("/cardapio/comanda")).toBe("/cardapio/comanda");
    expect(scrubPath("/fotos/a/b/c/d.webp")).toBe("/fotos/[...path]");
    expect(scrubPath("/c/abc/def")).toBe("/c/[code]/def");
  });

  it("origem só no começo, e URL inválida vira a raiz", () => {
    expect(scrubPath("/a/b://d")).toBe("/a/b://d");
    expect(scrubPath("http://")).toBe("/");
    expect(scrubPath("//outro.com/c/SEGREDO")).toBe("/c/[code]");
  });

  it("mantém caminhos sem dado", () => {
    expect(scrubPath("/pedidos/cozinha")).toBe("/pedidos/cozinha");
    expect(scrubPath("")).toBe("/");
  });

  it("não confunde /cardapio com /c/", () => {
    expect(scrubPath("/cardapio")).toBe("/cardapio");
  });
});

describe("scrubText (spec 027, US3.2)", () => {
  it("tira e-mails", () => {
    expect(scrubText("usuário ana.souza+x@gmail.com não achado")).toBe("usuário [e-mail] não achado");
    expect(scrubText("dono@empresa.com.br.")).toBe("[e-mail].");
    // Pasta do pnpm na pilha do servidor não é e-mail (o fim tem de ser letras).
    expect(scrubText("next@16.4.6_@babel+core@7.29.7_@opentelemetry+api@1.10.0")).not.toContain("[e-mail]");
  });

  it("tira textos entre aspas (valores digitados)", () => {
    expect(scrubText('invalid input syntax for type numeric: "12,5abc"')).toBe(
      "invalid input syntax for type numeric: [valor]",
    );
    expect(scrubText("nome 'Maria da Silva' repetido")).toBe("nome [valor] repetido");
    expect(scrubText("campo `Joao` vazio")).toBe("campo [valor] vazio");
  });

  it("tira o valor do par (chave)=(valor) do Postgres", () => {
    expect(scrubText("Key (restaurant_id, name)=(abc, Pizza do João) already exists.")).toBe(
      "Key (restaurant_id, name)=([valor]) already exists.",
    );
  });

  it("tira valores em reais", () => {
    expect(scrubText("pagamento de R$ 1.234,56 maior que o total")).toBe(
      "pagamento de [valor] maior que o total",
    );
    expect(scrubText("troco R$12,00")).toBe("troco [valor]");
  });

  it("tira números longos (telefone, CPF, cartão)", () => {
    expect(scrubText("cliente 11987654321 e CPF 123.456.789-09")).toBe("cliente [número] e CPF [número]");
    expect(scrubText("(11) 98765-4321")).toBe("[número]");
    expect(scrubText("código 123456 e 12345")).toBe("código [número] e 12345");
    expect(scrubText("cartão 12345678901234567890")).toBe("cartão [número]");
    expect(scrubText("Next 16.4.6 e 1.234")).toBe("Next 16.4.6 e 1.234");
  });

  it("tira sequências com cara de token (letras e números, 20 ou mais)", () => {
    expect(scrubText("token GA7nG3rPJ9imQT6ySsNfjDtyjY8d6WBim6L3XQMh_8M vencido")).toBe(
      "token [código] vencido",
    );
    expect(scrubText("12abcdefghijklmnopqrstuvwxyz")).toBe("[código]");
    expect(scrubText("a1234567890123456789")).toBe("[código]");
    // Só letras não é token: nome de função ou módulo continua legível.
    expect(scrubText("webpack_internal_module_name")).toBe("webpack_internal_module_name");
  });

  it("limpa caminhos com código dentro do texto (pilha, URL)", () => {
    expect(scrubText("at https://x.com/c/ABCDEF?x=1 linha")).toContain("/c/[code]");
    expect(scrubText("GET /m/abc failed")).toBe("GET /m/[token] failed");
    expect(scrubText("/t/abc caiu")).toBe("/t/[token] caiu");
    expect(scrubText("at https://x.com/c/ABC:12:345")).toBe("at https://x.com/c/[code]:12:345");
    // Linha e coluna de um script da própria página continuam na pilha.
    expect(scrubText("at https://x.com/c/ABCDEF:1:2")).toBe("at https://x.com/c/[code]:1:2");
    expect(scrubText("em http://localhost:3000 e http://localhost:3000/t/abc:3:4")).toBe(
      "em http://localhost:3000/ e http://localhost:3000/t/[token]:3:4",
    );
  });

  it("mantém nomes de arquivo, linhas e mensagens comuns", () => {
    const frame = "at render (webpack-internal:///./src/app/page.tsx:12:34)";
    expect(scrubText(frame)).toBe(frame);
    expect(scrubText("Cannot read properties of undefined (reading 'id')")).toBe(
      "Cannot read properties of undefined (reading [valor])",
    );
    expect(scrubText("Erro de teste do monitoramento")).toBe("Erro de teste do monitoramento");
  });

  it("não deixa UUID nem números curtos de linha virarem outra coisa", () => {
    expect(scrubText("pedido 01a25d5c-d134-7022-8b8e-359f360fd8de não achado")).toBe(
      "pedido [id] não achado",
    );
    expect(scrubText("linha 1234")).toBe("linha 1234");
    // Coluna do código minificado do navegador.
    expect(scrubText("at a (https://x.com/_next/static/chunks/0f8a.js:1:234567)")).toBe(
      "at a (https://x.com/_next/static/chunks/0f8a.js:1:234567)",
    );
  });

  it("corta textos muito longos", () => {
    expect(scrubText("a ".repeat(5000)).length).toBeLessThanOrEqual(4000);
  });
});

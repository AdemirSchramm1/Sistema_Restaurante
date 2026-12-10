import { describe, expect, it } from "vitest";
import type { ErrorEvent } from "@sentry/nextjs";
import { scrubEvent } from "./scrub-event";

/** Defesa em profundidade (spec 027, R6): o `beforeSend` limpa de novo tudo o que o SDK juntar. */
describe("scrubEvent", () => {
  const dirty = (): ErrorEvent => ({
    type: undefined,
    message: "falha para ana@x.com",
    transaction: "/c/SEGREDO123",
    user: { id: "u1", email: "ana@x.com", ip_address: "203.0.113.7" },
    request: {
      url: "https://site.com/m/TOKEN?email=a@b.com",
      method: "POST",
      headers: { cookie: "better-auth.session_token=abc", "x-forwarded-for": "203.0.113.7" },
      cookies: { a: "b" },
      data: { password: "123" },
      query_string: "token=abc",
    },
    breadcrumbs: [{ message: "console: ana@x.com" }],
    extra: { body: "segredo" },
    tags: { tela: "/c/SEGREDO123", restaurante: "r1" },
    exception: {
      values: [
        {
          type: "Error",
          value: 'Key (email)=(ana@x.com) already exists "x"',
          stacktrace: {
            frames: [
              {
                filename: "https://site.com/t/TOKEN",
                abs_path: "https://site.com/t/TOKEN",
                function: "render",
                vars: { senha: "123" },
                context_line: 'const email = "ana@x.com"',
                pre_context: ["a"],
                post_context: ["b"],
              },
            ],
          },
        },
      ],
    },
  });

  it("apaga usuário, cabeçalhos, cookies, corpo, query, extra e breadcrumbs", () => {
    const e = scrubEvent(dirty());
    expect(e.user).toBeUndefined();
    expect(e.breadcrumbs).toEqual([]);
    expect(e.extra).toBeUndefined();
    expect(e.request).toEqual({ url: "https://site.com/m/[token]", method: "POST" });
  });

  it("limpa mensagem, exceção, pilha, transação e tags", () => {
    const e = scrubEvent(dirty());
    expect(e.message).toBe("falha para [e-mail]");
    expect(e.transaction).toBe("/c/[code]");
    expect(e.tags).toEqual({ tela: "/c/[code]", restaurante: "r1" });
    const ex = e.exception!.values![0]!;
    expect(ex.value).toBe("Key (email)=([valor]) already exists [valor]");
    expect(ex.stacktrace!.frames![0]).toEqual({
      filename: "https://site.com/t/[token]",
      abs_path: "https://site.com/t/[token]",
      function: "render",
    });
  });

  it("evento sem nada opcional passa", () => {
    expect(scrubEvent({ type: undefined })).toEqual({ type: undefined, breadcrumbs: [] });
  });

  it("partes que faltam ficam de fora; tag que não é texto fica como está", () => {
    const e = scrubEvent({
      type: undefined,
      request: { headers: { cookie: "x" } },
      tags: { n: 1, ok: true },
      exception: {
        values: [{ type: "Error", stacktrace: { frames: [{ function: "f" }] } }, { type: "Error" }],
      },
    });
    expect(e.request).toEqual({});
    expect(e.tags).toEqual({ n: 1, ok: true });
    expect(e.exception!.values![0]).toEqual({ type: "Error", stacktrace: { frames: [{ function: "f" }] } });
  });

  it("URL relativa do pedido fica só com o caminho limpo", () => {
    expect(scrubEvent({ type: undefined, request: { url: "/c/SEGREDO?x=1" } }).request).toEqual({
      url: "/c/[code]",
    });
  });
});

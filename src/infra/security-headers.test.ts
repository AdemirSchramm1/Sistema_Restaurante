import { describe, expect, it } from "vitest";
import { SECURITY_HEADERS } from "./security-headers";

const header = (key: string) => SECURITY_HEADERS.find((h) => h.key === key)?.value;

// O que a resposta de toda página diz ao navegador (docs/sistema/08-deploy.md, passo 8.2).
describe("cabeçalhos de segurança", () => {
  it("outro site não põe as telas numa moldura (clique enganado no caixa)", () => {
    expect(header("X-Frame-Options")).toBe("SAMEORIGIN");
    expect(header("Content-Security-Policy")).toBe("frame-ancestors 'self'");
  });

  it("a câmera só vale para o próprio site; microfone e localização, para ninguém", () => {
    expect(header("Permissions-Policy")).toBe(
      "camera=(self), microphone=(), geolocation=(), payment=(), usb=()",
    );
  });

  it("o navegador não adivinha o tipo do arquivo nem manda o endereço inteiro para outro site", () => {
    expect(header("X-Content-Type-Options")).toBe("nosniff");
    expect(header("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
  });

  it("depois da primeira visita, só https por dois anos", () => {
    expect(header("Strict-Transport-Security")).toBe("max-age=63072000; includeSubDomains");
  });

  it("não repete cabeçalho", () => {
    const keys = SECURITY_HEADERS.map((h) => h.key.toLowerCase());
    expect(new Set(keys).size).toBe(keys.length);
  });
});

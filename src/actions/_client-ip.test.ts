import { describe, expect, it } from "vitest";
import { clientIp } from "./_client-ip";

describe("IP do cliente (spec 023, FR-003; spec 028, FR-003)", () => {
  it("o primeiro endereço do X-Forwarded-For, sem espaços", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": " 203.0.113.7 , 10.0.0.1" }))).toBe("203.0.113.7");
    expect(clientIp(new Headers({ "x-forwarded-for": "2001:db8::1" }))).toBe("2001:db8::1");
  });

  it("sem o cabeçalho, ou vazio, não há IP", () => {
    expect(clientIp(new Headers())).toBeNull();
    expect(clientIp(new Headers({ "x-forwarded-for": " , 10.0.0.1" }))).toBeNull();
  });

  it("não usa outros cabeçalhos que o cliente escreve sozinho", () => {
    expect(
      clientIp(new Headers({ "x-real-ip": "198.51.100.1", "cf-connecting-ip": "198.51.100.2" })),
    ).toBeNull();
  });
});

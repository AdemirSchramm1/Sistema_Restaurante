import { describe, expect, it } from "vitest";
import { testEnv } from "../harness";
import type { ErrorReport } from "../../../src/application/ports";
import { reportClientError } from "../../../src/application/monitoring/client-error";

/** Aviso de erro do navegador (spec 027, US2 e US3), com o limitador de verdade no PostgreSQL. */
function setup(restaurantId: string | null = "r1") {
  const env = testEnv();
  const sent: ErrorReport[] = [];
  const ports = {
    deps: env.deps,
    reporter: { report: async (r: ErrorReport) => void sent.push(r) },
    restaurant: async () => restaurantId,
  };
  return { env, sent, ports };
}

const body = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    name: "TypeError",
    message: 'não achei "Maria" (ana@x.com)',
    stack: "TypeError: x\n    at https://site.com/c/SEGREDO123:1:2",
    path: "/cardapio/comanda/SEGREDO123?x=1",
    ...over,
  });

describe("reportClientError", () => {
  it("repassa limpo, com restaurante e tela, marcado como navegador", async () => {
    const { sent, ports } = setup();
    expect(await reportClientError(ports, { body: body(), ip: "203.0.113.1" })).toBe("SENT");
    expect(sent).toEqual([
      {
        kind: "browser",
        screen: "/cardapio/comanda/[code]",
        restaurantId: "r1",
        name: "TypeError",
        message: "não achei [valor] ([e-mail])",
        stack: "TypeError: x\n    at https://site.com/c/[code]:1:2",
        test: false,
      },
    ]);
  });

  it("corpo inválido é descartado sem gastar a vez do IP", async () => {
    const { sent, ports, env } = setup();
    expect(await reportClientError(ports, { body: "{", ip: "203.0.113.2" })).toBe("DROPPED");
    expect(sent).toEqual([]);
    const left = await env.deps.attempts.consume("clientErrorByIp:203.0.113.2", {
      windowSeconds: 300,
      max: 30,
    });
    expect(left.allowed).toBe(true);
  });

  it("no máximo 30 por IP a cada 5 minutos; outro IP tem a sua conta", async () => {
    const { sent, ports, env } = setup();
    const results = [];
    for (let i = 0; i < 31; i++)
      results.push(await reportClientError(ports, { body: body(), ip: "203.0.113.3" }));
    expect(results.filter((r) => r === "SENT")).toHaveLength(30);
    expect(results.at(-1)).toBe("DROPPED");
    expect(await reportClientError(ports, { body: body(), ip: "203.0.113.4" })).toBe("SENT");
    expect(sent).toHaveLength(31);
    env.clock.advance(5 * 60 * 1000);
    expect(await reportClientError(ports, { body: body(), ip: "203.0.113.3" })).toBe("SENT");
  });

  it("falha ao descobrir o restaurante não impede o aviso", async () => {
    const { sent, ports } = setup();
    ports.restaurant = async () => {
      throw new Error("banco fora");
    };
    expect(await reportClientError(ports, { body: body(), ip: "203.0.113.5" })).toBe("SENT");
    expect(sent[0]!.restaurantId).toBeNull();
  });
});

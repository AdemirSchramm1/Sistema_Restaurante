import { afterEach, describe, expect, it, vi } from "vitest";
import type { ErrorReport } from "@/application/ports";
import { MonitoringTestError } from "@/application/monitoring/report";
import {
  clientErrorResponse,
  headersFrom,
  reportRequestError,
  restaurantFromHeaders,
  withTimeout,
} from "./_errors";

/** Erro no servidor pelo `onRequestError` do Next (spec 027, US1). */
function ports(restaurant: () => Promise<string | null> = async () => "r1") {
  const sent: ErrorReport[] = [];
  return { sent, reporter: { report: async (r: ErrorReport) => void sent.push(r) }, restaurant };
}

const request = { path: "/c/SEGREDO?x=1", method: "GET", headers: { cookie: "a=b", "user-agent": "x" } };

afterEach(() => vi.useRealTimers());

describe("reportRequestError", () => {
  it("manda tipo, tela (padrão da rota), restaurante e o erro limpo", async () => {
    const p = ports();
    await reportRequestError(
      new Error("falhou para ana@x.com"),
      request,
      { routeType: "render", routePath: "/c/[code]" },
      p,
    );
    expect(p.sent).toEqual([
      expect.objectContaining({
        kind: "render",
        screen: "/c/[code]",
        restaurantId: "r1",
        name: "Error",
        message: "falhou para [e-mail]",
        test: false,
      }),
    ]);
  });

  it("sem padrão da rota, usa o caminho limpo", async () => {
    const p = ports();
    await reportRequestError(new Error("x"), request, { routeType: "route", routePath: "" }, p);
    expect(p.sent[0]!.screen).toBe("/c/[code]");
  });

  it("marca o erro de teste do gerente (tipo ação)", async () => {
    const p = ports();
    await reportRequestError(
      new MonitoringTestError(),
      { ...request, path: "/equipe/monitoramento" },
      { routeType: "action", routePath: "/equipe/monitoramento" },
      p,
    );
    expect(p.sent[0]).toMatchObject({ kind: "action", test: true, name: "MonitoringTestError" });
  });

  it("restaurante que demora ou falha vira desconhecido, e o erro sai assim mesmo", async () => {
    const slow = ports(() => new Promise(() => {}));
    vi.useFakeTimers();
    const done = reportRequestError(new Error("x"), request, { routeType: "render", routePath: "/" }, slow);
    await vi.advanceTimersByTimeAsync(1500);
    await done;
    expect(slow.sent[0]!.restaurantId).toBeNull();

    const broken = ports(async () => {
      throw new Error("banco fora");
    });
    await reportRequestError(new Error("x"), request, { routeType: "render", routePath: "/" }, broken);
    expect(broken.sent[0]!.restaurantId).toBeNull();
  });

  it("falha no envio não derruba nada: só vai para o log, sem dado pessoal", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await reportRequestError(
      new Error("x"),
      request,
      { routeType: "render", routePath: "/" },
      {
        restaurant: async () => null,
        reporter: {
          report: async () => {
            throw new Error("sentry fora para ana@x.com");
          },
        },
      },
    );
    expect(spy).toHaveBeenCalledWith(
      "[monitoramento] não foi possível avisar o erro:",
      "sentry fora para [e-mail]",
    );
    spy.mockRestore();
  });
});

describe("ajudantes", () => {
  it("headersFrom junta valores repetidos (cookie com ponto e vírgula)", () => {
    const h = headersFrom({ cookie: ["a=1", "b=2"], "user-agent": "x", vazio: undefined });
    expect(h.get("cookie")).toBe("a=1; b=2");
    expect(h.has("vazio")).toBe(false);
    expect(h.get("user-agent")).toBe("x");
  });

  it("withTimeout devolve o valor, ou null quando passa do prazo ou falha", async () => {
    expect(await withTimeout(Promise.resolve("ok"), 10)).toBe("ok");
    expect(await withTimeout(Promise.reject(new Error("x")), 10)).toBeNull();
    vi.useFakeTimers();
    const p = withTimeout(new Promise(() => {}), 10);
    await vi.advanceTimersByTimeAsync(10);
    expect(await p).toBeNull();
  });
});

describe("clientErrorResponse (POST /api/erros)", () => {
  const allow = { attempts: { consume: async () => ({ allowed: true, retryAfterSeconds: 0 }) } } as never;
  const body = JSON.stringify({ name: "Error", message: "m", stack: null, path: "/t/SEGREDO" });
  const post = (b: string, headers: Record<string, string> = {}) =>
    new Request("http://x/api/erros", { method: "POST", body: b, headers });

  it("repassa e responde 204 sem cache", async () => {
    const p = ports();
    const res = await clientErrorResponse(
      allow,
      p,
      post(body, { "x-forwarded-for": "203.0.113.9, 10.0.0.1" }),
    );
    expect(res.status).toBe(204);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(p.sent).toEqual([
      expect.objectContaining({ kind: "browser", screen: "/t/[token]", restaurantId: "r1" }),
    ]);
  });

  it("corpo que se diz maior que 8 KB nem é lido", async () => {
    const p = ports();
    const res = await clientErrorResponse(allow, p, post(body, { "content-length": "9000" }));
    expect(res.status).toBe(204);
    expect(p.sent).toEqual([]);
  });

  it("falha no caminho responde 204 do mesmo jeito", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = {
      attempts: {
        consume: async () => {
          throw new Error("banco fora");
        },
      },
    } as never;
    const res = await clientErrorResponse(broken, ports(), post(body));
    expect(res.status).toBe(204);
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe("restaurantFromHeaders sem banco para a sessão", () => {
  it("sessão que falha não impede achar o restaurante pelo cookie do tablet", async () => {
    const deps = {
      betterAuth: { api: { getSession: () => Promise.reject(new Error("banco fora")) } },
      global: {
        membershipForUser: async () => null,
        menuAccessByTokenHash: async (h: string) =>
          h === "hash:tab%" ? { restaurantId: "r9", menuAccessId: "a", kind: "TABLET" } : null,
      },
      tokens: { hash: (t: string) => `hash:${t}` },
    } as never;
    expect(await restaurantFromHeaders(deps, new Headers({ cookie: "x; menu_tablet=tab%25" }))).toBe("r9");
  });
});

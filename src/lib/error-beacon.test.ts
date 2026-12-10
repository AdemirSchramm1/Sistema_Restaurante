// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { installErrorBeacon } from "./error-beacon";

/** Ouvinte de erros do navegador (spec 027, US2, R4). */
let sent: { url: string; body: Record<string, unknown> }[];
let uninstall: () => void;

beforeEach(() => {
  uninstall?.();
  sent = [];
  Object.defineProperty(window.navigator, "sendBeacon", {
    configurable: true,
    value: vi.fn((url: string, body: string) => {
      sent.push({ url, body: JSON.parse(body) });
      return true;
    }),
  });
  window.history.replaceState(null, "", "/c/SEGREDO?x=1");
  uninstall = installErrorBeacon(window);
});

const fire = (error: unknown, extra: Partial<ErrorEventInit> = {}) =>
  window.dispatchEvent(
    new ErrorEvent("error", { error, message: (error as Error)?.message ?? "", ...extra }),
  );

const reject = (reason: unknown) => {
  const ev = new Event("unhandledrejection") as Event & { reason: unknown };
  ev.reason = reason;
  window.dispatchEvent(ev);
};

describe("installErrorBeacon", () => {
  it("manda exceção sem tratamento para a nossa rota, com o caminho (o servidor limpa)", () => {
    fire(new TypeError("x is undefined"));
    expect(sent).toHaveLength(1);
    expect(sent[0]!.url).toBe("/api/erros");
    expect(sent[0]!.body).toMatchObject({ name: "TypeError", message: "x is undefined", path: "/c/SEGREDO" });
    expect(String(sent[0]!.body.stack)).toContain("x is undefined");
  });

  it("manda promessa rejeitada, com Error ou com outro valor", () => {
    reject(new Error("falhou"));
    reject("texto solto");
    expect(sent.map((s) => s.body.message)).toEqual(["falhou", "texto solto"]);
    expect(sent[1]!.body).toMatchObject({ name: "Error", stack: null });
  });

  it("não manda erro que veio do servidor (tem digest): o servidor já avisou", () => {
    fire(Object.assign(new Error("An error occurred in the Server Components render."), { digest: "123" }));
    reject(Object.assign(new Error("ação"), { digest: "9" }));
    expect(sent).toEqual([]);
  });

  it("ignora 'Script error.' de outra origem e erro de extensão do navegador", () => {
    window.dispatchEvent(new ErrorEvent("error", { message: "Script error." }));
    fire(new Error("da extensão"), { filename: "chrome-extension://abc/content.js" });
    fire(new Error("da extensão"), { filename: "moz-extension://abc/content.js" });
    expect(sent).toEqual([]);
  });

  it("não repete a mesma mensagem e para em 5 por página", () => {
    fire(new Error("igual"));
    fire(new Error("igual"));
    for (let i = 0; i < 10; i++) fire(new Error(`erro ${i}`));
    expect(sent.map((s) => s.body.message)).toEqual(["igual", "erro 0", "erro 1", "erro 2", "erro 3"]);
  });

  it("corta mensagem e pilha para caber nos 8 KB da rota", () => {
    const e = new Error("m".repeat(5000));
    e.stack = "s".repeat(20000);
    fire(e);
    expect(String(sent[0]!.body.message)).toHaveLength(2000);
    expect(String(sent[0]!.body.stack)).toHaveLength(5000);
    expect(JSON.stringify(sent[0]!.body).length).toBeLessThan(8192);
  });

  it("sem sendBeacon, usa fetch com keepalive; falha no envio não vira outro erro", () => {
    Object.defineProperty(window.navigator, "sendBeacon", { configurable: true, value: undefined });
    const fetchMock = vi.fn(() => Promise.reject(new Error("offline")));
    vi.stubGlobal("fetch", fetchMock);
    fire(new Error("sem beacon"));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/erros",
      expect.objectContaining({ method: "POST", keepalive: true }),
    );
    vi.unstubAllGlobals();
  });

  it("devolve a função que desliga o ouvinte", () => {
    uninstall();
    // Sem `error` no evento: com o ouvinte desligado, o Vitest trataria um Error como exceção solta.
    window.dispatchEvent(new ErrorEvent("error", { message: "depois" }));
    reject("depois também");
    expect(sent).toEqual([]);
  });
});

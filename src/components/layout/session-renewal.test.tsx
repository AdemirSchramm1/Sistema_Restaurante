// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { SessionRenewal, SESSION_RENEWAL_URL } from "./session-renewal";

/**
 * A renderização da tela lê a sessão sem renovar (o Next não deixa gravar cookie ali). Quem renova é
 * esta chamada à rota do Better Auth, que grava o cookie novo junto com o prazo novo no banco.
 */
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("renovação da sessão pelo navegador", () => {
  it("chama a rota da sessão uma vez ao abrir a tela, sem nada no cache", () => {
    const fetch = vi.fn(() => Promise.resolve(new Response("{}")));
    vi.stubGlobal("fetch", fetch);
    const { rerender } = render(<SessionRenewal />);
    rerender(<SessionRenewal />);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(SESSION_RENEWAL_URL, {
      cache: "no-store",
      credentials: "same-origin",
    });
    expect(SESSION_RENEWAL_URL).toBe("/api/auth/get-session");
  });

  it("sem internet, não quebra a tela nem avisa nada", async () => {
    const fetch = vi.fn(() => Promise.reject(new TypeError("Failed to fetch")));
    vi.stubGlobal("fetch", fetch);
    const { container } = render(<SessionRenewal />);
    await Promise.resolve();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(container.innerHTML).toBe("");
  });
});

// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { HiddenOn } from "./hidden-on";

/**
 * O casco das telas não sabe em que tela está: ele não se desenha de novo a cada navegação. O que
 * ele mostra vem pronto do servidor, e o navegador só esconde numa tela (validação da 021, B8.1).
 */
const nav = vi.hoisted(() => ({ path: "/caixa" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.path }));
afterEach(cleanup);

describe("esconder numa tela o que o casco mostra", () => {
  it("nas outras telas, mostra o que veio do servidor", () => {
    nav.path = "/caixa";
    render(
      <HiddenOn path="/pedidos/comandas">
        <p>Aviso</p>
      </HiddenOn>,
    );
    expect(screen.getByText("Aviso")).toBeTruthy();
  });

  it("some na tela indicada e nas de dentro dela", () => {
    for (const path of ["/pedidos/comandas", "/pedidos/comandas/imprimir"]) {
      nav.path = path;
      const { container } = render(
        <HiddenOn path="/pedidos/comandas">
          <p>Aviso</p>
        </HiddenOn>,
      );
      expect(container.textContent).toBe("");
      cleanup();
    }
  });
});

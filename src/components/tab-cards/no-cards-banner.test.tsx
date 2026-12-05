// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { NoCardsBanner } from "./no-cards-banner";

/**
 * Restaurante no modo Comanda sem nenhuma comanda (revisão 2026-12-04): o restaurante novo nasce
 * assim, e sem comanda nenhum pedido entra. O aviso fica no topo das telas do gerente.
 */
const nav = vi.hoisted(() => ({ path: "/estoque/itens" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.path }));
afterEach(cleanup);

describe("aviso de modo Comanda sem comandas", () => {
  it("diz que nenhum pedido entra e leva para Comandas, onde dá para criar ou trocar de modo", () => {
    nav.path = "/estoque/itens";
    render(<NoCardsBanner />);
    expect(screen.getByRole("status").textContent).toBe(
      "O restaurante está no modo Comanda e ainda não tem comandas: sem elas, nenhum pedido entra. " +
        "Crie as comandas ou troque para Conta por mesa. Ir para Comandas",
    );
    expect(screen.getByRole("link", { name: "Ir para Comandas" }).getAttribute("href")).toBe(
      "/pedidos/comandas",
    );
  });

  it("na própria tela Comandas não aparece: ela já mostra que não há comandas", () => {
    nav.path = "/pedidos/comandas";
    const { container } = render(<NoCardsBanner />);
    expect(container.textContent).toBe("");
  });
});

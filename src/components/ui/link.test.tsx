// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";

const seen = vi.hoisted(() => ({ props: [] as Record<string, unknown>[] }));
vi.mock("next/link", () => ({
  default: (props: Record<string, unknown>) => {
    seen.props.push(props);
    return <a href={String(props.href)}>{props.children as React.ReactNode}</a>;
  },
}));

import { Link } from "./link";

afterEach(() => {
  cleanup();
  seen.props = [];
});

/**
 * Teste de carga de 2026-11-29: cada atualização automática (cozinha, garçom, caixa, lançar) apaga a
 * pré-carga do Next e cada link visível pedia a página de novo: 13 chamadas ao servidor a cada 5 s
 * por tela aberta, em vez de 1. As páginas são dinâmicas e sem `loading.tsx`, então a pré-carga só
 * trazia a casca (1,4 kB) e não acelerava nada.
 */
describe("Link do sistema", () => {
  it("não pré-carrega a página do link", () => {
    render(<Link href="/pedidos/cozinha">Cozinha</Link>);
    expect(seen.props[0]).toMatchObject({ href: "/pedidos/cozinha", prefetch: false });
  });

  it("quem precisa pode pedir a pré-carga", () => {
    render(
      <Link href="/caixa" prefetch>
        Caixa
      </Link>,
    );
    expect(seen.props[0]).toMatchObject({ prefetch: true });
  });
});

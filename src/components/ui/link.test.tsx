// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const seen = vi.hoisted(() => ({ props: [] as Record<string, unknown>[] }));
vi.mock("next/link", () => ({
  default: (props: Record<string, unknown>) => {
    seen.props.push(props);
    return (
      <a
        href={String(props.href)}
        target={props.target as string | undefined}
        onClick={props.onClick as React.MouseEventHandler<HTMLAnchorElement>}
      >
        {props.children as React.ReactNode}
      </a>
    );
  },
}));

import { Link } from "./link";
import { OFFLINE_NAVIGATION_EVENT } from "./offline-navigation";

afterEach(() => {
  cleanup();
  seen.props = [];
  vi.restoreAllMocks();
});

function setOnline(online: boolean) {
  vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(online);
}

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

/**
 * Validação da 020 (A6.1) e de 2026-12-25: sem internet, o clique no menu fazia o Next desistir da
 * navegação no cliente e carregar a página pelo navegador, que mostrava a página de erro dele. A
 * pessoa saía do app e a tela não voltava sozinha.
 */
describe("Link do sistema sem internet", () => {
  it("não troca de tela e avisa que está sem conexão", () => {
    setOnline(false);
    const onClick = vi.fn();
    const warned = vi.fn();
    window.addEventListener(OFFLINE_NAVIGATION_EVENT, warned);
    render(
      <Link href="/estoque/produtos" onClick={onClick}>
        Produtos
      </Link>,
    );
    const click = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
    screen.getByRole("link", { name: "Produtos" }).dispatchEvent(click);
    window.removeEventListener(OFFLINE_NAVIGATION_EVENT, warned);
    expect(click.defaultPrevented).toBe(true);
    expect(warned).toHaveBeenCalledTimes(1);
    // Quem usa o clique para fechar o menu não fecha: a tela não mudou.
    expect(onClick).not.toHaveBeenCalled();
  });

  it("com internet, o clique segue para o Next como sempre", () => {
    setOnline(true);
    const onClick = vi.fn();
    const warned = vi.fn();
    window.addEventListener(OFFLINE_NAVIGATION_EVENT, warned);
    render(
      <Link href="/estoque/produtos" onClick={onClick}>
        Produtos
      </Link>,
    );
    const click = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
    screen.getByRole("link", { name: "Produtos" }).dispatchEvent(click);
    window.removeEventListener(OFFLINE_NAVIGATION_EVENT, warned);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(warned).not.toHaveBeenCalled();
  });

  it("abrir em outra aba (Ctrl, botão do meio, target) fica com o navegador", () => {
    setOnline(false);
    const warned = vi.fn();
    window.addEventListener(OFFLINE_NAVIGATION_EVENT, warned);
    render(
      <>
        <Link href="/caixa">Caixa</Link>
        <Link href="/caixa/contas" target="_blank">
          Contas
        </Link>
      </>,
    );
    const caixa = screen.getByRole("link", { name: "Caixa" });
    fireEvent.click(caixa, { ctrlKey: true });
    fireEvent.click(caixa, { metaKey: true });
    fireEvent.click(caixa, { shiftKey: true });
    fireEvent.click(caixa, { button: 1 });
    fireEvent.click(screen.getByRole("link", { name: "Contas" }));
    window.removeEventListener(OFFLINE_NAVIGATION_EVENT, warned);
    expect(warned).not.toHaveBeenCalled();
  });
});

// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { CardDesk } from "./card-desk";
import { NoOpenTabs, OpenTabLink, type OpenTabCard } from "./open-tabs";

/**
 * Spec 021, US4-1 e US4-4 (T040): o Caixa no modo Comanda, com a leitura e a lista. Os cartões e a
 * lista vazia chegam desenhados do servidor, como a página manda (validação da 021, B8.1).
 */

vi.mock("@/components/qr-reader/lazy-qr-reader", () => ({ LazyQrReader: () => null }));
afterEach(cleanup);

const NOW = "2026-11-11T21:00:00.000Z";
const card = (id: string, number: number): OpenTabCard => ({
  id,
  tableName: null,
  card: { number, tables: ["12"], phone: false },
  openedAt: NOW,
  total: "9.90",
  remaining: "9.90",
  pendingOrders: 0,
});
const tabs = [card("c45", 45), card("c46", 46), card("c145", 145)];
const desk = (list: OpenTabCard[]) => (
  <CardDesk
    tabs={list.map((t) => ({
      id: t.id,
      cardNumber: t.card?.number ?? null,
      link: <OpenTabLink tab={t} serverNow={NOW} />,
    }))}
    empty={<NoOpenTabs cards />}
    open={vi.fn()}
  />
);
const shown = () => screen.queryAllByRole("link").map((l) => l.getAttribute("href"));

describe("Caixa no modo Comanda (spec 021, US4-4)", () => {
  it("o campo Ler comanda em cima e as comandas abertas embaixo; o número digitado mostra só aquela comanda", () => {
    render(desk(tabs));
    expect(shown()).toEqual(["/caixa/c45", "/caixa/c46", "/caixa/c145"]);
    const input = screen.getByLabelText("Ler comanda");
    // Número inteiro, como na tela Comandas: "45" não mostra a 145 (validação da 021, achado 9).
    fireEvent.change(input, { target: { value: "45" } });
    expect(shown()).toEqual(["/caixa/c45"]);
    fireEvent.change(input, { target: { value: "145" } });
    expect(shown()).toEqual(["/caixa/c145"]);
    fireEvent.change(input, { target: { value: "046" } });
    expect(shown()).toEqual(["/caixa/c46"]);
    fireEvent.change(input, { target: { value: "9" } });
    expect(shown()).toEqual([]);
    expect(screen.getByText("Nenhuma comanda aberta com o número 9.")).toBeTruthy();
    fireEvent.change(input, { target: { value: "" } });
    expect(shown()).toHaveLength(3);
  });

  it("a conta de mesa reaberta no modo Comanda aparece na lista inteira, não na busca", () => {
    const table: OpenTabCard = { ...card("t12", 0), tableName: "12", card: null };
    render(desk([table, card("c45", 45)]));
    expect(shown()).toEqual(["/caixa/t12", "/caixa/c45"]);
    fireEvent.change(screen.getByLabelText("Ler comanda"), { target: { value: "12" } });
    expect(screen.getByText("Nenhuma comanda aberta com o número 12.")).toBeTruthy();
  });

  it("sem conta aberta: diz que nenhuma comanda tem conta aberta, e a leitura continua ali", () => {
    render(desk([]));
    expect(screen.getByText("Nenhuma comanda com conta aberta.")).toBeTruthy();
    expect(screen.getByText("A conta abre sozinha no primeiro pedido da comanda.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Ler comanda"), { target: { value: "45" } });
    expect(screen.getByText("Nenhuma comanda com conta aberta.")).toBeTruthy();
  });
});

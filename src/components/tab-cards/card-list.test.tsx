// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ActionState } from "@/actions/_session";
import { CardList, type CardRowView } from "./card-list";

afterEach(cleanup);

const answer =
  (seen: Record<string, FormDataEntryValue>[] = []) =>
  async (_p: ActionState, f: FormData): Promise<ActionState> => {
    seen.push(Object.fromEntries(f));
    return { ok: true, data: undefined, at: 1 };
  };

const card = (number: number, over: Partial<CardRowView> = {}): CardRowView => ({
  id: `c${number}`,
  number,
  label: `Comanda ${String(number).padStart(3, "0")}`,
  active: true,
  version: 2,
  total: null,
  ...over,
});

const rows = [
  card(44),
  card(45, { total: "64.90" }),
  card(46, { active: false }),
  card(47, { active: false, total: "10.00", version: 5 }),
];

const row = (label: string) => screen.getByRole("listitem", { name: label });

describe("lista das comandas (spec 021, US2)", () => {
  it("a situação de cada comanda em texto: Livre, Em uso com o total ou Inativa", () => {
    render(<CardList cards={rows} rotateAction={answer()} activeAction={answer()} />);
    expect(within(row("Comanda 044")).getByText("Livre")).toBeTruthy();
    expect(within(row("Comanda 045")).getByText("Em uso · R$ 64,90")).toBeTruthy();
    expect(within(row("Comanda 046")).getByText("Inativa")).toBeTruthy();
    expect(within(row("Comanda 047")).getByText("Inativa · em uso · R$ 10,00")).toBeTruthy();
  });

  it("imprimir o cartão de uma comanda ativa; a inativa não imprime", () => {
    render(<CardList cards={rows} rotateAction={answer()} activeAction={answer()} />);
    const link = within(row("Comanda 045")).getByRole("link", { name: "Imprimir o cartão da Comanda 045" });
    expect(link.getAttribute("href")).toBe("/pedidos/comandas/imprimir?de=45&ate=45");
    expect(within(row("Comanda 046")).queryByRole("link")).toBeNull();
  });

  it("Trocar QR code pede confirmação: o cartão impresso para de funcionar", async () => {
    const seen: Record<string, FormDataEntryValue>[] = [];
    render(<CardList cards={rows} rotateAction={answer(seen)} activeAction={answer()} />);
    const r = row("Comanda 045");
    fireEvent.click(within(r).getByRole("button", { name: "Trocar QR code" }));
    expect(within(r).getByText("O cartão impresso desta comanda vai parar de funcionar.")).toBeTruthy();
    fireEvent.click(within(r).getByRole("button", { name: "Cancelar" }));
    expect(within(r).queryByText(/vai parar de funcionar/)).toBeNull();
    fireEvent.click(within(r).getByRole("button", { name: "Trocar QR code" }));
    await act(async () => {
      fireEvent.click(within(r).getByRole("button", { name: "Sim, trocar o QR code" }));
    });
    expect(seen).toEqual([{ id: "c45", version: "2" }]);
  });

  it("Inativar e Reativar pedem confirmação; a conta aberta continua no Caixa", async () => {
    const seen: Record<string, FormDataEntryValue>[] = [];
    render(<CardList cards={rows} rotateAction={answer()} activeAction={answer(seen)} />);
    const busy = row("Comanda 045");
    fireEvent.click(within(busy).getByRole("button", { name: "Inativar" }));
    expect(
      within(busy).getByText("A Comanda 045 para de aceitar pedidos. A conta aberta dela continua no Caixa."),
    ).toBeTruthy();
    await act(async () => {
      fireEvent.click(within(busy).getByRole("button", { name: "Sim, inativar" }));
    });
    const free = row("Comanda 044");
    fireEvent.click(within(free).getByRole("button", { name: "Inativar" }));
    expect(within(free).getByText("A Comanda 044 para de aceitar pedidos.")).toBeTruthy();

    const off = row("Comanda 047");
    expect(within(off).queryByRole("button", { name: "Trocar QR code" })).toBeNull();
    fireEvent.click(within(off).getByRole("button", { name: "Reativar" }));
    expect(within(off).getByText("A Comanda 047 volta a aceitar pedidos.")).toBeTruthy();
    await act(async () => {
      fireEvent.click(within(off).getByRole("button", { name: "Sim, reativar" }));
    });
    expect(seen).toEqual([
      { id: "c45", version: "2", active: "false" },
      { id: "c47", version: "5", active: "true" },
    ]);
  });
});

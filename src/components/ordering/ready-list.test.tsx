// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ActionState } from "@/actions/_session";
import { ReadyList } from "./ready-list";

afterEach(cleanup);

describe("tela do garçom (spec 009 US4)", () => {
  it("mostra a mesa em destaque e o botão 'Entregue'", () => {
    render(
      <ReadyList
        deliver={async () => null}
        orders={[
          {
            id: "o1",
            number: 4,
            tableName: "12",
            readyAt: "2026-11-08T20:00:00.000Z",
            version: 3,
            lines: [{ quantity: 1, productName: "X-Burger", changes: ["SEM cebola"] }],
          },
        ]}
      />,
    );
    const card = screen.getByRole("article", { name: "Mesa 12, pedido 4" });
    expect(within(card).getByRole("heading", { name: "Mesa 12" })).toBeTruthy();
    expect(within(card).getByText("1 × X-Burger")).toBeTruthy();
    expect(within(card).getByRole("button", { name: "Entregue" })).toBeTruthy();
  });

  it("mostra quem lançou e a observação (spec 015, US5)", () => {
    render(
      <ReadyList
        deliver={async () => null}
        orders={[
          {
            id: "o1",
            number: 4,
            tableName: "12",
            readyAt: "2026-11-08T20:00:00.000Z",
            version: 3,
            placedBy: "João",
            lines: [{ quantity: 1, productName: "Purê", changes: [], kitchenNote: "bem quente" }],
          },
        ]}
      />,
    );
    const card = screen.getByRole("article", { name: "Mesa 12, pedido 4" });
    expect(within(card).getByText("João")).toBeTruthy();
    expect(within(card).getByText(/bem quente/)).toBeTruthy();
  });

  it("pedido do tablet: 'Mesa 12 · tablet' (spec 016, FR-008)", () => {
    render(
      <ReadyList
        deliver={async () => null}
        orders={[
          {
            id: "o1",
            number: 4,
            tableName: "12",
            source: "TABLET",
            readyAt: "2026-11-08T20:00:00.000Z",
            version: 3,
            lines: [{ quantity: 1, productName: "X-Burger", changes: [] }],
          },
        ]}
      />,
    );
    const card = screen.getByRole("article", { name: "Mesa 12 · tablet, pedido 4" });
    expect(within(card).getByRole("heading", { name: "Mesa 12 · tablet" })).toBeTruthy();
  });

  it("sem pedidos prontos diz que não há nada para levar", () => {
    render(<ReadyList deliver={async () => null} orders={[]} />);
    expect(screen.getByText("Nenhum pedido pronto para levar.")).toBeTruthy();
  });

  it("'Entregue' é o botão verde, grande para o toque (spec 012)", () => {
    render(
      <ReadyList
        deliver={async () => null}
        orders={[
          {
            id: "o1",
            number: 4,
            tableName: "12",
            readyAt: "2026-11-08T20:00:00.000Z",
            version: 3,
            lines: [{ quantity: 1, productName: "X-Burger", changes: [] }],
          },
        ]}
      />,
    );
    const button = screen.getByRole("button", { name: "Entregue" });
    expect(button.className).toContain("bg-success");
    expect(button.className).toContain("h-12");
  });
});

describe("garçom responde no toque (spec 020, US1)", () => {
  const ready = (id: string, number: number) => ({
    id,
    number,
    tableName: "12",
    readyAt: "2026-11-08T20:00:00.000Z",
    version: 3,
    lines: [{ quantity: 1, productName: "X-Burger", changes: [] }],
  });

  it("'Entregue' tira o pedido da lista antes de o servidor responder; recusado, ele volta com o aviso", async () => {
    let resolve!: (s: ActionState) => void;
    const deliver = vi.fn(() => new Promise<ActionState>((r) => (resolve = r)));
    render(<ReadyList deliver={deliver} orders={[ready("o1", 4), ready("o2", 5)]} />);

    await act(async () => {
      fireEvent.click(
        within(screen.getByRole("article", { name: "Mesa 12, pedido 4" })).getByRole("button", {
          name: "Entregue",
        }),
      );
    });
    expect(screen.queryByRole("article", { name: "Mesa 12, pedido 4" })).toBeNull();
    expect(screen.getByRole("article", { name: "Mesa 12, pedido 5" })).toBeTruthy();
    const data = (deliver.mock.calls[0] as unknown as [ActionState, FormData])[1];
    expect(Object.fromEntries(data)).toEqual({ id: "o1", version: "3" });

    await act(async () =>
      resolve({
        ok: false,
        error: { code: "STALE_RECORD" as const, message: "Este pedido mudou em outra tela." },
        at: 1,
      }),
    );
    const back = screen.getByRole("article", { name: "Mesa 12, pedido 4" });
    expect(within(back).getByText("Este pedido mudou em outra tela.")).toBeTruthy();
  });
});

describe("garçom com comanda (spec 021, FR-006)", () => {
  type ReadyOrderView = Parameters<typeof ReadyList>[0]["orders"][number];
  it("mostra a mesa e a comanda; o pedido do celular diz a comanda e celular", () => {
    const ready = (id: string, number: number, over: Partial<ReadyOrderView>): ReadyOrderView => ({
      id,
      number,
      tableName: "12",
      readyAt: "2026-11-08T20:00:00.000Z",
      version: 3,
      lines: [{ quantity: 1, productName: "X-Burger", changes: [] }],
      ...over,
    });
    render(
      <ReadyList
        deliver={async () => null}
        orders={[
          ready("a", 4, { source: "STAFF", cardNumber: 45 }),
          ready("b", 5, { source: "QR", tableName: null, cardNumber: 47 }),
        ]}
      />,
    );
    expect(
      within(screen.getByRole("article", { name: "Mesa 12 · Comanda 045, pedido 4" })).getByRole("heading", {
        name: "Mesa 12 · Comanda 045",
      }),
    ).toBeTruthy();
    expect(
      within(screen.getByRole("article", { name: "Comanda 047 · celular, pedido 5" })).getByRole("heading", {
        name: "Comanda 047 · celular",
      }),
    ).toBeTruthy();
  });
});

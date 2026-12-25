// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ActionState } from "@/actions/_session";
import { ReadyList } from "./ready-list";
import { STEP_FAILED_TEXT, STEP_TIMEOUT_MS, STEP_TIMEOUT_TEXT } from "./optimistic-step";
import { SCREEN_STALE_EVENT } from "./screen-stale-event";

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

  it("sem conexão, 'Entregue' devolve o pedido à lista com o aviso de que ele não mudou (validação 020, A4.1)", async () => {
    const deliver = vi.fn(() => Promise.reject(new TypeError("Failed to fetch")));
    render(<ReadyList deliver={deliver} orders={[ready("o1", 4)]} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Entregue" }));
    });
    const back = screen.getByRole("article", { name: "Mesa 12, pedido 4" });
    expect(within(back).getByRole("alert").textContent).toBe(STEP_FAILED_TEXT);
  });

  it("recusado e fora da lista, o aviso fica no topo com o número do pedido (validação 020, A4.1)", async () => {
    let resolve!: (s: ActionState) => void;
    const deliver = () => new Promise<ActionState>((r) => (resolve = r));
    const view = render(<ReadyList deliver={deliver} orders={[ready("o1", 4), ready("o2", 5)]} />);
    await act(async () => {
      fireEvent.click(
        within(screen.getByRole("article", { name: "Mesa 12, pedido 4" })).getByRole("button", {
          name: "Entregue",
        }),
      );
    });
    view.rerender(<ReadyList deliver={deliver} orders={[ready("o2", 5)]} />);
    await act(async () =>
      resolve({
        ok: false,
        error: { code: "STALE_RECORD" as const, message: "Este pedido mudou em outra tela." },
        at: 1,
      }),
    );
    expect(screen.queryByRole("article", { name: "Mesa 12, pedido 4" })).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("Pedido 4: Este pedido mudou em outra tela.");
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

/** Validação do PR #62 (A4.1.1, A4.1.2) no garçom. */
describe("garçom: toque sem resposta e aviso de falha (validação do PR #62)", () => {
  const ready = (id: string, number: number) => ({
    id,
    number,
    tableName: "12",
    readyAt: "2026-11-08T20:00:00.000Z",
    version: 3,
    lines: [{ quantity: 1, productName: "X-Burger", changes: [] }],
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("'Entregue' sem resposta no limite de tempo: o pedido volta com o aviso de que pode ter mudado e a tela pede atualização", async () => {
    vi.useFakeTimers();
    const stale = vi.fn();
    window.addEventListener(SCREEN_STALE_EVENT, stale);
    render(<ReadyList deliver={() => new Promise<ActionState>(() => {})} orders={[ready("o1", 4)]} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Entregue" }));
    });
    expect(screen.queryByRole("article", { name: "Mesa 12, pedido 4" })).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(STEP_TIMEOUT_MS);
    });
    const back = screen.getByRole("article", { name: "Mesa 12, pedido 4" });
    expect(within(back).getByRole("alert").textContent).toBe(STEP_TIMEOUT_TEXT);
    expect(stale).toHaveBeenCalledTimes(1);
    window.removeEventListener(SCREEN_STALE_EVENT, stale);
  });

  it("a falha não pisca um aviso no topo antes de o pedido voltar (um aviso só, no cartão)", async () => {
    const added: string[] = [];
    const observer = new MutationObserver((records) => {
      for (const r of records)
        for (const n of r.addedNodes)
          if (n instanceof Element)
            for (const a of [n, ...n.querySelectorAll("[role=alert]")].filter((e) =>
              e.matches("[role=alert]"),
            ))
              added.push(a.closest("article") ? "cartão" : "topo");
    });
    observer.observe(document.body, { childList: true, subtree: true });
    render(
      <ReadyList
        deliver={() => Promise.reject(new TypeError("Failed to fetch"))}
        orders={[ready("o1", 4)]}
      />,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Entregue" }));
    });
    observer.disconnect();
    expect(added).toEqual(["cartão"]);
  });

  it("tocar 'Entregue' de novo tira o aviso anterior na hora, sem levá-lo para o topo", async () => {
    let calls = 0;
    let resolve!: (s: ActionState) => void;
    const deliver = () =>
      ++calls === 1
        ? Promise.reject(new TypeError("Failed to fetch"))
        : new Promise<ActionState>((r) => (resolve = r));
    render(<ReadyList deliver={deliver} orders={[ready("o1", 4)]} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Entregue" }));
    });
    expect(screen.getByRole("alert").textContent).toBe(STEP_FAILED_TEXT);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Entregue" }));
    });
    expect(screen.queryByRole("article")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    await act(async () => resolve({ ok: true, data: null, at: 1 }));
  });
});

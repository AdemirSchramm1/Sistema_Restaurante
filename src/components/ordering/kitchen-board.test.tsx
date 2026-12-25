// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ActionState } from "@/actions/_session";
import { KitchenBoard, type KitchenOrderView } from "./kitchen-board";
import { STEP_FAILED_TEXT, STEP_TIMEOUT_MS, STEP_TIMEOUT_TEXT } from "./optimistic-step";
import { SCREEN_STALE_EVENT } from "./screen-stale-event";

afterEach(cleanup);

const noop = async () => null;
const order = (over: Partial<KitchenOrderView>): KitchenOrderView => ({
  id: "o1",
  number: 1,
  tableName: "12",
  submittedAt: "2026-11-08T20:00:00.000Z",
  status: "RECEIVED",
  late: false,
  version: 1,
  lines: [{ quantity: 2, productName: "X-Burger", changes: ["+ 2 Fatia de queijo", "SEM cebola"] }],
  ...over,
});
const props = { serverNow: "2026-11-08T20:05:00.000Z", advance: noop, cancel: noop };

describe("quadro da cozinha (spec 009 US4)", () => {
  it("mostra mesa, número, há quanto tempo e as mudanças embaixo do produto", () => {
    render(<KitchenBoard {...props} orders={[order({})]} />);
    const card = screen.getByRole("article", { name: "Pedido 1, Mesa 12" });
    expect(within(card).getByText("Mesa 12")).toBeTruthy();
    expect(within(card).getByText("há 5 min")).toBeTruthy();
    expect(within(card).getByText("2 × X-Burger")).toBeTruthy();
    expect(
      within(card)
        .getAllByRole("listitem")
        .some((li) => li.textContent === "SEM cebola"),
    ).toBe(true);
  });

  it("quem lançou embaixo da mesa e a observação em destaque (spec 015, US2)", () => {
    render(
      <KitchenBoard
        {...props}
        orders={[
          order({
            placedBy: "João",
            lines: [{ quantity: 1, productName: "Purê", changes: [], kitchenNote: "bem quente" }],
          }),
          order({ id: "o2", number: 2, placedBy: "QR code" }),
        ]}
      />,
    );
    const one = screen.getByRole("article", { name: "Pedido 1, Mesa 12" });
    expect(within(one).getByText("João")).toBeTruthy();
    expect(within(one).getByText(/bem quente/)).toBeTruthy();
    expect(
      within(screen.getByRole("article", { name: "Pedido 2, Mesa 12" })).getByText("QR code"),
    ).toBeTruthy();
  });

  it("pedido do tablet: 'Mesa 12 · tablet' (spec 016, FR-008)", () => {
    render(<KitchenBoard {...props} orders={[order({ source: "TABLET" })]} />);
    const card = screen.getByRole("article", { name: "Pedido 1, Mesa 12 · tablet" });
    expect(within(card).getByText("Mesa 12 · tablet")).toBeTruthy();
  });

  it("botão de cada situação", () => {
    render(
      <KitchenBoard
        {...props}
        orders={[
          order({}),
          order({ id: "o2", number: 2, status: "PREPARING" }),
          order({ id: "o3", number: 3, status: "READY" }),
        ]}
      />,
    );
    const card = (n: number) => screen.getByRole("article", { name: `Pedido ${n}, Mesa 12` });
    expect(within(card(1)).getByRole("button", { name: "Começar preparo" })).toBeTruthy();
    expect(within(card(2)).getByRole("button", { name: "Pronto" })).toBeTruthy();
    expect(within(card(3)).queryByRole("button", { name: "Pronto" })).toBeNull();
    const ready = screen.getByRole("article", { name: "Pedido 3, Mesa 12" });
    expect(within(ready).getByText("Esperando o garçom")).toBeTruthy();
  });

  it("'Atrasado' em texto, não só em cor", () => {
    render(<KitchenBoard {...props} orders={[order({ late: true })]} />);
    expect(screen.getByText("Atrasado")).toBeTruthy();
  });

  it("pedido que chega depois aparece como 'Novo'", () => {
    const { rerender } = render(<KitchenBoard {...props} orders={[order({})]} />);
    expect(screen.queryByText("Novo")).toBeNull();
    rerender(<KitchenBoard {...props} orders={[order({}), order({ id: "o2", number: 2 })]} />);
    const card = screen.getByRole("article", { name: "Pedido 2, Mesa 12" });
    expect(within(card).getByText("Novo")).toBeTruthy();
    expect(within(screen.getByRole("article", { name: "Pedido 1, Mesa 12" })).queryByText("Novo")).toBeNull();
  });

  it("cancelar pede o motivo; 'Outro' pede o texto", () => {
    render(<KitchenBoard {...props} orders={[order({})]} />);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar pedido 1" }));
    const reason = screen.getByLabelText("Motivo") as HTMLSelectElement;
    expect(Array.from(reason.options).map((o) => o.text)).toEqual([
      "Escolha",
      "Cliente desistiu",
      "Produto acabou",
      "Pedido indevido",
      "Lançado errado",
      "Outro",
    ]);
    expect(screen.queryByLabelText("Qual o motivo?")).toBeNull();
    fireEvent.change(reason, { target: { value: "OTHER" } });
    expect(screen.getByLabelText("Qual o motivo?")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Confirmar cancelamento" })).toBeTruthy();
  });

  it("cancelar pedido em preparo ou pronto pergunta se os ingredientes já foram usados (padrão Sim)", async () => {
    const calls: Record<string, string>[] = [];
    const cancel = async (_p: ActionState, form: FormData): Promise<ActionState> => {
      calls.push(Object.fromEntries([...form.entries()].map(([k, v]) => [k, String(v)])));
      return { ok: true, data: null, at: 1 };
    };
    render(
      <KitchenBoard
        {...props}
        cancel={cancel}
        orders={[order({ status: "PREPARING", version: 2 }), order({ id: "o3", number: 3, status: "READY" })]}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancelar pedido 1" }));
    const question = screen.getByRole("group", { name: "Os ingredientes já foram usados?" });
    expect(
      (within(question).getByRole("radio", { name: "Sim, vão para a perda" }) as HTMLInputElement).checked,
    ).toBe(true);
    expect(within(question).getByRole("radio", { name: "Não, voltam para o estoque" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "CUSTOMER_GAVE_UP" } });
    fireEvent.click(within(question).getByRole("radio", { name: "Não, voltam para o estoque" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Confirmar cancelamento" }));
    });
    expect(calls).toEqual([{ id: "o1", version: "2", reason: "CUSTOMER_GAVE_UP", ingredientsUsed: "false" }]);

    fireEvent.click(screen.getByRole("button", { name: "Cancelar pedido 3" }));
    expect(screen.getByRole("group", { name: "Os ingredientes já foram usados?" })).toBeTruthy();
  });

  it("pedido só recebido não pergunta pelos ingredientes", () => {
    render(<KitchenBoard {...props} orders={[order({})]} />);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar pedido 1" }));
    expect(screen.queryByRole("group", { name: "Os ingredientes já foram usados?" })).toBeNull();
  });

  it("Voltar fecha o cancelamento sem cancelar", () => {
    const cancel = vi.fn(noop);
    render(<KitchenBoard {...props} cancel={cancel} orders={[order({})]} />);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar pedido 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(screen.queryByLabelText("Motivo")).toBeNull();
    expect(cancel).not.toHaveBeenCalled();
  });

  it("cada etapa tem a cor de status do manual: Recebido azul, Em preparo âmbar, Pronto verde (spec 022)", () => {
    render(
      <KitchenBoard
        {...props}
        orders={[
          order({}),
          order({ id: "o2", number: 2, status: "PREPARING" }),
          order({ id: "o3", number: 3, status: "READY" }),
        ]}
      />,
    );
    const stage = (name: string) => screen.getByRole("region", { name }).getAttribute("data-stage");
    expect([stage("Recebidos"), stage("Em preparo"), stage("Prontos")]).toEqual([
      "info",
      "warning",
      "success",
    ]);
    const card = (n: number) => screen.getByRole("article", { name: `Pedido ${n}, Mesa 12` }).className;
    expect(card(1)).toContain("border-l-info");
    expect(card(2)).toContain("border-l-warning-strong");
    expect(card(3)).toContain("border-l-success");
  });

  it("a marca âmbar de Em preparo usa o âmbar forte, visível no cartão branco e na coluna creme (validação 022, C1.1)", () => {
    render(<KitchenBoard {...props} orders={[order({ id: "o2", number: 2, status: "PREPARING" })]} />);
    const column = screen.getByRole("region", { name: "Em preparo" });
    expect(column.querySelector('[aria-hidden="true"].rounded-full')?.className).toContain(
      "bg-warning-strong",
    );
    expect(screen.getByRole("article", { name: "Pedido 2, Mesa 12" }).className).toContain(
      "border-l-warning-strong",
    );
  });

  it("os botões da cozinha são grandes para o toque e 'Pronto' é verde manjericão (spec 012)", () => {
    render(
      <KitchenBoard {...props} orders={[order({}), order({ id: "o2", number: 2, status: "PREPARING" })]} />,
    );
    const start = screen.getByRole("button", { name: "Começar preparo" });
    const done = screen.getByRole("button", { name: "Pronto" });
    expect(start.className).toContain("h-11");
    expect(done.className).toContain("h-11");
    expect(done.className).toContain("bg-success");
  });
});

describe("cozinha responde no toque (spec 020, US1)", () => {
  const deferred = () => {
    let resolve!: (s: ActionState) => void;
    const promise = new Promise<ActionState>((r) => (resolve = r));
    return { promise, resolve };
  };
  const column = (name: string) => screen.getByRole("region", { name });
  const stale = {
    ok: false as const,
    error: { code: "STALE_RECORD" as const, message: "Este pedido mudou em outra tela." },
    at: 1,
  };

  it("'Começar preparo' leva o cartão para Em preparo antes de o servidor responder", async () => {
    const answer = deferred();
    const advance = vi.fn(() => answer.promise);
    render(<KitchenBoard {...props} advance={advance} orders={[order({})]} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Começar preparo" }));
    });

    expect(within(column("Em preparo")).getByRole("article", { name: "Pedido 1, Mesa 12" })).toBeTruthy();
    expect(within(column("Recebidos")).queryByRole("article")).toBeNull();
    expect(advance).toHaveBeenCalledTimes(1);
    const data = (advance.mock.calls[0] as unknown as [ActionState, FormData])[1];
    expect(Object.fromEntries(data)).toEqual({ id: "o1", version: "1", to: "PREPARING" });
    await act(async () => answer.resolve({ ok: true, data: null, at: 1 }));
  });

  it("'Pronto' leva o cartão para Prontos na hora", async () => {
    const answer = deferred();
    render(
      <KitchenBoard {...props} advance={() => answer.promise} orders={[order({ status: "PREPARING" })]} />,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Pronto" }));
    });
    expect(within(column("Prontos")).getByRole("article", { name: "Pedido 1, Mesa 12" })).toBeTruthy();
    await act(async () => answer.resolve({ ok: true, data: null, at: 1 }));
  });

  it("se o servidor recusa, o cartão volta e o aviso aparece", async () => {
    const answer = deferred();
    render(<KitchenBoard {...props} advance={() => answer.promise} orders={[order({})]} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Começar preparo" }));
    });
    await act(async () => answer.resolve(stale));

    const card = within(column("Recebidos")).getByRole("article", { name: "Pedido 1, Mesa 12" });
    expect(within(card).getByText("Este pedido mudou em outra tela.")).toBeTruthy();
    expect(within(column("Em preparo")).queryByRole("article")).toBeNull();
  });

  it("sem conexão (a ação nem chega ao servidor), o cartão volta e o aviso diz que o pedido não mudou (validação 020, A4.1)", async () => {
    const advance = vi.fn(() => Promise.reject(new TypeError("Failed to fetch")));
    render(<KitchenBoard {...props} advance={advance} orders={[order({})]} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Começar preparo" }));
    });

    const card = within(column("Recebidos")).getByRole("article", { name: "Pedido 1, Mesa 12" });
    expect(within(card).getByRole("alert").textContent).toBe(STEP_FAILED_TEXT);
    expect(within(column("Em preparo")).queryByRole("article")).toBeNull();
  });

  it("resposta sem estado (erro no servidor), o cartão volta com o mesmo aviso (validação 020, A4.1)", async () => {
    const advance = vi.fn(async () => undefined as unknown as ActionState);
    render(<KitchenBoard {...props} advance={advance} orders={[order({})]} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Começar preparo" }));
    });
    const card = within(column("Recebidos")).getByRole("article", { name: "Pedido 1, Mesa 12" });
    expect(within(card).getByRole("alert").textContent).toBe(STEP_FAILED_TEXT);
  });

  it("recusado e fora da lista (cancelado em outra tela), o aviso fica acima das colunas com o número do pedido (validação 020, A4.1)", async () => {
    const answer = deferred();
    const view = render(
      <KitchenBoard {...props} advance={() => answer.promise} orders={[order({ number: 84 })]} />,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Começar preparo" }));
    });
    // A ação recarrega a lista do servidor, que já não tem o pedido.
    view.rerender(<KitchenBoard {...props} advance={() => answer.promise} orders={[]} />);
    await act(async () => answer.resolve(stale));

    expect(screen.queryByRole("article")).toBeNull();
    const notice = screen.getByRole("alert");
    expect(notice.textContent).toContain("Pedido 84: Este pedido mudou em outra tela.");
    fireEvent.click(within(notice).getByRole("button", { name: "OK" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("cozinha: o próximo botão espera o servidor (spec 020, US1)", () => {
  it("logo depois de 'Começar preparo', o 'Pronto' do mesmo pedido fica desligado até a resposta", async () => {
    let resolve!: (s: ActionState) => void;
    render(
      <KitchenBoard
        {...props}
        advance={() => new Promise<ActionState>((r) => (resolve = r))}
        orders={[order({})]}
      />,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Começar preparo" }));
    });
    expect((screen.getByRole("button", { name: "Pronto" }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => resolve({ ok: true, data: null, at: 1 }));
  });
});

describe("cozinha com comanda (spec 021, FR-006)", () => {
  it("mostra a mesa, o canal e a comanda; o pedido do celular não tem mesa", () => {
    render(
      <KitchenBoard
        {...props}
        orders={[
          order({ id: "a", number: 1, source: "STAFF", cardNumber: 45 }),
          order({ id: "b", number: 2, source: "TABLET", cardNumber: 46 }),
          order({ id: "c", number: 3, source: "QR", tableName: null, cardNumber: 47 }),
        ]}
      />,
    );
    for (const [n, place] of [
      [1, "Mesa 12 · Comanda 045"],
      [2, "Mesa 12 · tablet · Comanda 046"],
      [3, "Comanda 047 · celular"],
    ] as const) {
      const card = screen.getByRole("article", { name: `Pedido ${n}, ${place}` });
      expect(within(card).getByText(place)).toBeTruthy();
    }
  });
});

/**
 * Validação do PR #62 (A4.1.2): a ação que não recebe resposta nenhuma deixava o cartão preso na
 * coluna nova, sem aviso, e a tela parava de se atualizar. Com o limite de tempo, o cartão volta,
 * o aviso diz que o pedido pode ter mudado e a tela pede uma atualização.
 */
describe("cozinha: toque sem resposta (validação do PR #62, A4.1.2)", () => {
  const column = (name: string) => screen.getByRole("region", { name });
  const never = () => new Promise<ActionState>(() => {});
  afterEach(() => {
    vi.useRealTimers();
  });

  it("sem resposta no limite de tempo, o cartão volta, o aviso diz que o pedido pode ter mudado e a tela pede atualização", async () => {
    vi.useFakeTimers();
    const stale = vi.fn();
    window.addEventListener(SCREEN_STALE_EVENT, stale);
    render(<KitchenBoard {...props} advance={never} orders={[order({})]} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Começar preparo" }));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(STEP_TIMEOUT_MS - 1);
    });
    expect(within(column("Em preparo")).getByRole("article")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(stale).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    const card = within(column("Recebidos")).getByRole("article", { name: "Pedido 1, Mesa 12" });
    expect(within(card).getByRole("alert").textContent).toBe(STEP_TIMEOUT_TEXT);
    expect(within(column("Em preparo")).queryByRole("article")).toBeNull();
    expect(stale).toHaveBeenCalledTimes(1);
    window.removeEventListener(SCREEN_STALE_EVENT, stale);
  });

  it("o limite é de 15 s: resposta lenta que chega antes vale normalmente", async () => {
    vi.useFakeTimers();
    expect(STEP_TIMEOUT_MS).toBe(15_000);
    let resolve!: (s: ActionState) => void;
    render(
      <KitchenBoard
        {...props}
        advance={() => new Promise<ActionState>((r) => (resolve = r))}
        orders={[order({})]}
      />,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Começar preparo" }));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(14_000);
    });
    await act(async () => resolve({ ok: true, data: null, at: 1 }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("a resposta que chega depois do limite não troca o aviso", async () => {
    vi.useFakeTimers();
    let resolve!: (s: ActionState) => void;
    render(
      <KitchenBoard
        {...props}
        advance={() => new Promise<ActionState>((r) => (resolve = r))}
        orders={[order({})]}
      />,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Começar preparo" }));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(STEP_TIMEOUT_MS);
    });
    await act(async () =>
      resolve({
        ok: false,
        error: { code: "STALE_RECORD", message: "Este pedido mudou em outra tela." },
        at: 1,
      }),
    );
    expect(screen.getAllByRole("alert").map((a) => a.textContent)).toEqual([STEP_TIMEOUT_TEXT]);
  });
});

/** Validação do PR #62 (A4.1.1, A4.1.4): o aviso aparece uma vez só e não fica dizendo o que já não é verdade. */
describe("cozinha: aviso de falha (validação do PR #62)", () => {
  const column = (name: string) => screen.getByRole("region", { name });

  it("cada falha cria um aviso só, já no cartão que voltou (o leitor de tela não fala duas vezes)", async () => {
    const added: string[] = [];
    const observer = new MutationObserver((records) => {
      for (const r of records)
        for (const n of r.addedNodes)
          if (n instanceof Element)
            for (const a of [n, ...n.querySelectorAll("[role=alert]")].filter((e) =>
              e.matches("[role=alert]"),
            ))
              added.push(a.closest("section")?.getAttribute("aria-label") ?? "fora do cartão");
    });
    observer.observe(document.body, { childList: true, subtree: true });
    render(
      <KitchenBoard
        {...props}
        advance={() => Promise.reject(new TypeError("Failed to fetch"))}
        orders={[order({})]}
      />,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Começar preparo" }));
    });
    observer.disconnect();
    expect(added).toEqual(["Recebidos"]);
  });

  it("tocar de novo tira o aviso da tentativa anterior na hora, sem levá-lo junto para a outra coluna", async () => {
    let calls = 0;
    let resolve!: (s: ActionState) => void;
    const advance = () =>
      ++calls === 1
        ? Promise.reject(new TypeError("Failed to fetch"))
        : new Promise<ActionState>((r) => (resolve = r));
    render(<KitchenBoard {...props} advance={advance} orders={[order({})]} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Começar preparo" }));
    });
    expect(screen.getByRole("alert").textContent).toBe(STEP_FAILED_TEXT);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Começar preparo" }));
    });
    expect(within(column("Em preparo")).getByRole("article")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    await act(async () => resolve({ ok: true, data: null, at: 1 }));
  });

  it("o aviso 'o pedido não mudou' sai quando o pedido muda em outra tela, e fica enquanto continua verdade", async () => {
    const advance = () => Promise.reject(new TypeError("Failed to fetch"));
    const view = render(<KitchenBoard {...props} advance={advance} orders={[order({})]} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Começar preparo" }));
    });
    expect(screen.getByRole("alert").textContent).toBe(STEP_FAILED_TEXT);

    // A tela se atualiza e o pedido continua igual: o aviso ainda é verdade.
    view.rerender(<KitchenBoard {...props} advance={advance} orders={[order({})]} />);
    expect(screen.getByRole("alert").textContent).toBe(STEP_FAILED_TEXT);

    // Outra pessoa começou o preparo: "não mudou" já não é verdade.
    view.rerender(
      <KitchenBoard {...props} advance={advance} orders={[order({ status: "PREPARING", version: 2 })]} />,
    );
    expect(within(column("Em preparo")).getByRole("article")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

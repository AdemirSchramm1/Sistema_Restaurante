// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { useState } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Cart, UNCERTAIN_ORDER_TEXT, type SubmitFn } from "./cart";
import { addToCart, type CartLine } from "./cart-state";

afterEach(cleanup);

const burger = {
  productId: "b",
  name: "X-Burger",
  basePrice: "28.00",
  quantity: 2,
  addons: [{ id: "q", name: "Fatia de queijo", price: "3.00", times: 2 }],
  removals: [{ kind: "ITEM" as const, id: "c", label: "Sem cebola" }],
};
const juice = { productId: "s", name: "Suco", basePrice: "9.00", quantity: 1, addons: [], removals: [] };

function Harness({
  submit,
  initial,
  onLockChange,
}: {
  submit: SubmitFn;
  initial: CartLine[];
  onLockChange?: (locked: boolean) => void;
}) {
  const [lines, setLines] = useState(initial);
  return <Cart lines={lines} onChange={setLines} submit={submit} onLockChange={onLockChange} />;
}
const start = (...l: (typeof burger | typeof juice)[]) => l.reduce<CartLine[]>((c, x) => addToCart(c, x), []);
const ok = {
  ok: true as const,
  data: { orderId: "o1", number: 7, total: "77.00", status: "RECEIVED" as const },
  at: 1,
};

describe("carrinho do celular (spec 009 US2, spec 010 US3)", () => {
  it("mostra linhas com as escolhas e o total; muda quantidade e tira linha", () => {
    render(<Harness submit={vi.fn()} initial={start(burger, juice)} />);
    expect(screen.getByText("+ 2 Fatia de queijo")).toBeTruthy();
    expect(screen.getByTestId("cart-total").textContent).toBe("R$ 77,00");
    fireEvent.click(screen.getByRole("button", { name: "Mais um Suco" }));
    expect(screen.getByTestId("cart-total").textContent).toBe("R$ 86,00");
    fireEvent.click(screen.getByRole("button", { name: "Tirar X-Burger do pedido" }));
    expect(screen.getByTestId("cart-total").textContent).toBe("R$ 18,00");
  });

  it("mesmo produto com escolhas diferentes fica em linhas separadas", () => {
    const lines = start(
      burger,
      { ...burger, quantity: 1, addons: [], removals: [] },
      { ...burger, quantity: 1 },
    );
    expect(lines.map((l) => l.quantity)).toEqual([3, 1]);
  });

  it("'Enviar pedido' fica indisponível com o pedido vazio", () => {
    render(<Harness submit={vi.fn()} initial={[]} />);
    expect(screen.getByRole("button", { name: "Enviar pedido" }).matches(":disabled")).toBe(true);
  });

  it("confirma com o resumo e envia; sucesso limpa o carrinho", async () => {
    const submit = vi.fn<SubmitFn>().mockResolvedValue(ok);
    render(<Harness submit={submit} initial={start(burger, juice)} />);
    fireEvent.click(screen.getByRole("button", { name: "Enviar pedido" }));
    const summary = screen.getByRole("dialog", { name: "Confira o pedido" });
    expect(summary.textContent).toContain("R$ 77,00");
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(await screen.findByText("Pedido enviado para a cozinha")).toBeTruthy();
    expect(screen.getByText(/Pedido nº 7/)).toBeTruthy();
    const sent = submit.mock.calls[0]![0];
    expect(sent.lines).toEqual([
      {
        recipeId: "b",
        quantity: 2,
        unitPrice: "34.00",
        addons: [{ addonId: "q", times: 2, unitPrice: "3.00" }],
        removals: [{ kind: "ITEM", id: "c" }],
      },
      { recipeId: "s", quantity: 1, unitPrice: "9.00", addons: [], removals: [] },
    ]);
    expect(screen.getByRole("button", { name: "Enviar pedido" }).matches(":disabled")).toBe(true);
  });

  it("nova tentativa depois de falha reusa o mesmo clientRequestId", async () => {
    const submit = vi.fn<SubmitFn>().mockRejectedValueOnce(new Error("rede")).mockResolvedValueOnce(ok);
    render(<Harness submit={submit} initial={start(juice)} />);
    fireEvent.click(screen.getByRole("button", { name: "Enviar pedido" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(await screen.findByText(UNCERTAIN_ORDER_TEXT)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await screen.findByText("Pedido enviado para a cozinha");
    expect(submit.mock.calls[0]![0].clientRequestId).toBe(submit.mock.calls[1]![0].clientRequestId);
  });

  it("preço mudado: avisa, atualiza o carrinho e pede nova confirmação", async () => {
    const submit = vi.fn<SubmitFn>().mockResolvedValueOnce({
      ok: false,
      error: {
        code: "PRICE_CHANGED",
        message: "x",
        details: { prices: [{ recipeId: "s", price: "10.00" }], addonPrices: [] },
      },
      at: 1,
    });
    render(<Harness submit={submit} initial={start(juice)} />);
    fireEvent.click(screen.getByRole("button", { name: "Enviar pedido" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(await screen.findByText("O preço de Suco mudou para R$ 10,00.")).toBeTruthy();
    expect(screen.getByRole("dialog", { name: "Confira o pedido" }).textContent).toContain("R$ 10,00");
    expect(screen.getByTestId("cart-total").textContent).toBe("R$ 10,00");
  });

  it("produto indisponível: avisa e tira do carrinho", async () => {
    const submit = vi.fn<SubmitFn>().mockResolvedValueOnce({
      ok: false,
      error: { code: "PRODUCT_UNAVAILABLE", message: "x", details: { recipeIds: ["s"], addonIds: [] } },
      at: 1,
    });
    render(<Harness submit={submit} initial={start(burger, juice)} />);
    fireEvent.click(screen.getByRole("button", { name: "Enviar pedido" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(await screen.findByText("Suco não está mais disponível.")).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId("cart-total").textContent).toBe("R$ 68,00"));
  });
});

describe("carrinho: respostas que faltavam (spec 018, US3)", () => {
  const fail = (code: string, details?: Record<string, unknown>) => ({
    ok: false as const,
    error: { code, message: "Mensagem do servidor.", details } as never,
    at: 1,
  });
  const send = () => {
    fireEvent.click(screen.getByRole("button", { name: "Enviar pedido" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
  };

  it("Menos um tira uma unidade", () => {
    render(<Harness submit={vi.fn()} initial={start(burger)} />);
    fireEvent.click(screen.getByRole("button", { name: "Menos um X-Burger" }));
    expect(screen.getByLabelText("Quantidade de X-Burger").textContent).toBe("1");
  });

  it("outra recusa sem detalhes mostra a mensagem; voltando, ela fica embaixo do total", async () => {
    render(
      <Harness submit={vi.fn<SubmitFn>().mockResolvedValue(fail("ACCESS_EXPIRED"))} initial={start(juice)} />,
    );
    send();
    expect(await screen.findByText("Mensagem do servidor.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(screen.getByRole("alert").textContent).toBe("Mensagem do servidor.");
  });

  it("preço mudado sem mudança que o carrinho reconheça: mostra a mensagem do servidor", async () => {
    render(
      <Harness
        submit={vi.fn<SubmitFn>().mockResolvedValue(fail("PRICE_CHANGED", { prices: [], addonPrices: [] }))}
        initial={start(juice)}
      />,
    );
    send();
    expect(await screen.findByText("Mensagem do servidor.")).toBeTruthy();
  });

  it("opção indisponível sem retirada nomeada: mantém o produto e mostra a mensagem", async () => {
    render(
      <Harness
        submit={vi
          .fn<SubmitFn>()
          .mockResolvedValue(fail("OPTION_UNAVAILABLE", { recipeId: "s", addonIds: [] }))}
        initial={start(juice)}
      />,
    );
    send();
    expect(await screen.findByText("Mensagem do servidor.")).toBeTruthy();
    expect(screen.getByRole("dialog", { name: "Confira o pedido" })).toBeTruthy();
  });

  it("tudo indisponível: esvazia o carrinho e fecha a conferência", async () => {
    render(
      <Harness
        submit={vi.fn<SubmitFn>().mockResolvedValue(fail("PRODUCT_UNAVAILABLE", { recipeIds: ["s"] }))}
        initial={start(juice)}
      />,
    );
    send();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("alert").textContent).toBe("Suco não está mais disponível.");
    expect(screen.getByText("Escolha os pratos e eles aparecem aqui.")).toBeTruthy();
  });
});

describe("a conferência do pedido é modal de verdade (spec 013, US6)", () => {
  it("enquanto está aberta, a página atrás fica inerte e a conferência fica fora dela", () => {
    render(
      <main>
        <Harness submit={vi.fn()} initial={start(juice)} />
      </main>,
    );
    const main = document.querySelector("main")!;
    expect(main.hasAttribute("inert")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Enviar pedido" }));
    const dialog = screen.getByRole("dialog", { name: "Confira o pedido" });
    expect(main.contains(dialog)).toBe(false);
    expect(main.hasAttribute("inert")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(main.hasAttribute("inert")).toBe(false);
  });
});

/**
 * Internet ruim (validação de 2026-11-29, item 6): a resposta do envio não voltou, então o pedido
 * pode ter chegado. Se o cliente mudasse o carrinho e confirmasse, o mesmo envio traria o pedido
 * antigo de volta e o que ele pôs depois sumiria sem aviso. O carrinho fica travado até uma
 * resposta do servidor.
 */
describe("carrinho: a resposta do envio não voltou", () => {
  const ok2 = { ...ok, data: { ...ok.data, total: "9.00" } };
  const sendAndLose = async () => {
    fireEvent.click(screen.getByRole("button", { name: "Enviar pedido" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(await screen.findByText(UNCERTAIN_ORDER_TEXT)).toBeTruthy();
  };

  it("trava as quantidades até a resposta; Confirmar de novo manda o mesmo envio e destrava", async () => {
    const onLockChange = vi.fn();
    const submit = vi
      .fn<SubmitFn>()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(ok2);
    render(<Harness submit={submit} initial={start(juice)} onLockChange={onLockChange} />);
    await sendAndLose();
    expect(onLockChange).toHaveBeenLastCalledWith(true);
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    // Fora da conferência o aviso continua, e nada muda o carrinho.
    expect(screen.getByRole("alert").textContent).toBe(UNCERTAIN_ORDER_TEXT);
    for (const name of ["Mais um Suco", "Menos um Suco", "Tirar Suco do pedido"])
      expect(screen.getByRole("button", { name }).matches(":disabled")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Enviar pedido" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await screen.findByText("Pedido enviado para a cozinha");
    expect(submit.mock.calls[1]![0]).toEqual(submit.mock.calls[0]![0]);
    expect(onLockChange).toHaveBeenLastCalledWith(false);
  });

  it("uma recusa do servidor destrava: nada foi gravado e o carrinho pode mudar", async () => {
    const onLockChange = vi.fn();
    const submit = vi
      .fn<SubmitFn>()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce({
        ok: false,
        error: { code: "ORDERING_PAUSED", message: "Pedidos pausados." } as never,
        at: 1,
      });
    render(<Harness submit={submit} initial={start(juice)} onLockChange={onLockChange} />);
    await sendAndLose();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(await screen.findByText("Pedidos pausados.")).toBeTruthy();
    expect(onLockChange).toHaveBeenLastCalledWith(false);
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(screen.getByRole("button", { name: "Mais um Suco" }).matches(":disabled")).toBe(false);
  });

  it("um envio que já tem resposta não trava", async () => {
    const onLockChange = vi.fn();
    render(
      <Harness
        submit={vi.fn<SubmitFn>().mockResolvedValue(ok)}
        initial={start(juice)}
        onLockChange={onLockChange}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Enviar pedido" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await screen.findByText("Pedido enviado para a cozinha");
    expect(onLockChange).not.toHaveBeenCalledWith(true);
  });
});

const reader = vi.hoisted(() => ({ onRead: null as ((text: string) => void) | null }));
vi.mock("@/components/qr-reader/lazy-qr-reader", () => ({
  LazyQrReader: ({ onRead }: { onRead: (text: string) => void }) => {
    reader.onRead = onRead;
    return <p>câmera ligada</p>;
  },
}));

describe("tablet no modo Comanda: a comanda a cada envio (spec 021, US5)", () => {
  const CODE = "k".repeat(43);
  const OTHER = "m".repeat(43);
  type Peek = NonNullable<React.ComponentProps<typeof Cart>["card"]>["peek"];
  const peekAs = (...labels: string[]) => {
    const fn = vi.fn<Peek>();
    for (const label of labels) fn.mockResolvedValueOnce({ ok: true, data: { label }, at: 1 });
    return fn;
  };
  function CardHarness({ submit, peek }: { submit: SubmitFn; peek: Peek }) {
    const [lines, setLines] = useState(start(burger, juice));
    return <Cart lines={lines} onChange={setLines} submit={submit} card={{ peek }} />;
  }
  const send = () => act(async () => fireEvent.click(screen.getByRole("button", { name: "Enviar pedido" })));
  const scan = (code = CODE) => act(async () => reader.onRead!(`https://restaurante.app/c/${code}`));
  const reading = () => screen.queryByRole("dialog", { name: "Leia a sua comanda" });
  /** A leitura da comanda chega por `import()` (validação da 021, B8.1): a tela espera por ela. */
  const camera = () =>
    screen.findByRole("heading", { name: "Mostre o QR code da sua comanda para a câmera" });
  const asking = (label = "Comanda 045") => screen.queryByRole("dialog", { name: `Enviar para a ${label}?` });

  it("Enviar pedido pede a comanda; lida, pergunta 'Enviar para a Comanda 045?' com o pedido; Confirmar manda para ela", async () => {
    const submit = vi.fn<SubmitFn>().mockResolvedValue(ok);
    render(<CardHarness submit={submit} peek={peekAs("Comanda 045")} />);
    await send();
    expect(await camera()).toBeTruthy();
    expect(reading()).toBeTruthy();
    await scan();
    const question = asking()!;
    expect(within(question).getByRole("heading", { name: "Enviar para a Comanda 045?" })).toBeTruthy();
    expect(question.textContent).toContain("2 × X-Burger");
    expect(question.textContent).toContain("R$ 77,00");
    fireEvent.click(within(question).getByRole("button", { name: "Confirmar" }));
    expect(await screen.findByText("Pedido enviado para a cozinha")).toBeTruthy();
    expect(submit.mock.calls[0]![0]).toMatchObject({ cardCode: CODE });
    expect(submit.mock.calls[0]![0].lines).toHaveLength(2);
  });

  it("Cancelar volta ao carrinho sem perder nada; o próximo envio lê a comanda de novo", async () => {
    const submit = vi.fn<SubmitFn>().mockResolvedValue(ok);
    render(<CardHarness submit={submit} peek={peekAs("Comanda 045", "Comanda 046")} />);
    await send();
    await camera();
    await scan();
    fireEvent.click(within(asking()!).getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByTestId("cart-total").textContent).toBe("R$ 77,00");
    await send();
    expect(await camera()).toBeTruthy();
    expect(reading()).toBeTruthy();
    await scan(OTHER);
    fireEvent.click(within(asking("Comanda 046")!).getByRole("button", { name: "Confirmar" }));
    await screen.findByText("Pedido enviado para a cozinha");
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit.mock.calls[0]![0].cardCode).toBe(OTHER);
  });

  it("Voltar ao carrinho na leitura não envia nada", async () => {
    const submit = vi.fn<SubmitFn>();
    render(<CardHarness submit={submit} peek={peekAs()} />);
    await send();
    await camera();
    fireEvent.click(screen.getByRole("button", { name: "Voltar ao carrinho" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(submit).not.toHaveBeenCalled();
  });

  it("depois de um envio, o próximo pedido lê a comanda de novo", async () => {
    const submit = vi.fn<SubmitFn>().mockResolvedValue(ok);
    function Refill() {
      const [lines, setLines] = useState(start(juice));
      return (
        <>
          <button type="button" onClick={() => setLines(start(juice))}>
            Mais um pedido
          </button>
          <Cart
            lines={lines}
            onChange={setLines}
            submit={submit}
            card={{ peek: peekAs("Comanda 045", "Comanda 045") }}
          />
        </>
      );
    }
    render(<Refill />);
    await send();
    await camera();
    await scan();
    fireEvent.click(within(asking()!).getByRole("button", { name: "Confirmar" }));
    await screen.findByText("Pedido enviado para a cozinha");
    fireEvent.click(screen.getByRole("button", { name: "Mais um pedido" }));
    await send();
    expect(await camera()).toBeTruthy();
    expect(reading()).toBeTruthy();
    expect(asking()).toBeNull();
  });

  it("sem resposta do envio: Confirmar de novo vai para a mesma comanda, também saindo e voltando (o mesmo envio)", async () => {
    const submit = vi
      .fn<SubmitFn>()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(ok);
    const peek = peekAs("Comanda 045");
    render(<CardHarness submit={submit} peek={peek} />);
    await send();
    await camera();
    await scan();
    fireEvent.click(within(asking()!).getByRole("button", { name: "Confirmar" }));
    expect(await screen.findByText(UNCERTAIN_ORDER_TEXT)).toBeTruthy();
    fireEvent.click(within(asking()!).getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(2));
    fireEvent.click(within(asking()!).getByRole("button", { name: "Cancelar" }));
    await send();
    // Sem ler de novo: o pedido pode já estar na Comanda 045.
    fireEvent.click(within(asking()!).getByRole("button", { name: "Confirmar" }));
    await screen.findByText("Pedido enviado para a cozinha");
    expect(peek).toHaveBeenCalledTimes(1);
    expect(new Set(submit.mock.calls.map((c) => `${c[0].clientRequestId} ${c[0].cardCode}`)).size).toBe(1);
  });

  it("recusa do envio (comanda inativada depois da leitura): a mensagem fica na pergunta", async () => {
    const submit = vi.fn<SubmitFn>().mockResolvedValueOnce({
      ok: false,
      error: { code: "CARD_INACTIVE", message: "Comanda 045 inativa. Use outra comanda." } as never,
      at: 1,
    });
    render(<CardHarness submit={submit} peek={peekAs("Comanda 045")} />);
    await send();
    await camera();
    await scan();
    fireEvent.click(within(asking()!).getByRole("button", { name: "Confirmar" }));
    expect(await within(asking()!).findByText("Comanda 045 inativa. Use outra comanda.")).toBeTruthy();
  });

  it("60 s na pergunta sem tocar em nada: volta ao carrinho e esquece a comanda", async () => {
    // A leitura chega por import(): já baixada, o relógio falso conta só os 60 s da pergunta.
    render(<CardHarness submit={vi.fn<SubmitFn>()} peek={peekAs()} />);
    await send();
    await camera();
    cleanup();
    vi.useFakeTimers();
    try {
      const peek = peekAs("Comanda 045", "Comanda 045");
      render(<CardHarness submit={vi.fn<SubmitFn>()} peek={peek} />);
      await send();
      await scan();
      act(() => vi.advanceTimersByTime(59_999));
      expect(asking()).toBeTruthy();
      act(() => vi.advanceTimersByTime(1));
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(screen.getByTestId("cart-total").textContent).toBe("R$ 77,00");
      await send();
      expect(reading()).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });
});

// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { StaffMenuView, TableOrdersView } from "@/application/ordering/staff-orders";
import { TableScreen, type PlaceFn } from "./table-screen";
import type { PeekFn } from "./card-step";
import { cartKey, loadCart, saveCart } from "./cart-storage";
import { UNCERTAIN_TEXT } from "./send-state";
import type { ErrorCode } from "@/domain/shared/result";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
beforeEach(() => localStorage.clear());

const menu: StaffMenuView = {
  table: { id: "m12", name: "12" },
  tab: null,
  qrOrdersOff: false,
  showSectionTitles: false,
  sections: [
    {
      id: null,
      name: "Outros",
      products: [
        {
          id: "chope",
          name: "Chope",
          price: "12.00",
          description: null,
          photo: null,
          addons: [],
          removables: [],
          soldOut: false,
        },
        {
          id: "pure",
          name: "Purê de batata",
          price: "18.00",
          description: null,
          photo: null,
          addons: [],
          removables: [{ kind: "ITEM", id: "sal", label: "Sem sal" }],
          soldOut: false,
        },
        {
          id: "pudim",
          name: "Pudim",
          price: "9.00",
          description: null,
          photo: null,
          addons: [],
          removables: [],
          soldOut: true,
        },
      ],
    },
  ],
};
const noOrders: TableOrdersView = { table: { id: "m12", name: "12" }, tab: null, orders: [] };
const key = cartKey("r1", "joao", "m12");
const noop = async () => null;

const screenWith = (place: PlaceFn, over: Partial<Parameters<typeof TableScreen>[0]> = {}) =>
  render(
    <TableScreen
      menu={menu}
      orders={noOrders}
      restaurantId="r1"
      userId="joao"
      timezone="America/Sao_Paulo"
      serverNow={new Date().toISOString()}
      place={place}
      deliver={noop}
      cancel={noop}
      {...over}
    />,
  );

const sent = { orderId: "o", number: 5, total: "24.00", tableName: "12", previousTabClosed: false };

const toCart = () => fireEvent.click(screen.getByRole("button", { name: /^Carrinho ·/ }));

describe("mesa no Lançar pedido (spec 015, US1, US3 a US6)", () => {
  it("Lista com + e −, esgotado no fim sem botão, barra do carrinho com total", () => {
    screenWith(vi.fn());
    fireEvent.click(screen.getByRole("button", { name: "Lista" }));
    expect(localStorage.getItem("garcom:modo")).toBe("lista");
    fireEvent.click(screen.getByRole("button", { name: "Mais um Chope" }));
    fireEvent.click(screen.getByRole("button", { name: "Mais um Chope" }));
    expect(screen.getByLabelText("No carrinho: Chope").textContent).toBe("2");
    fireEvent.click(screen.getByRole("button", { name: "Menos um Chope" }));
    expect(screen.getByRole("button", { name: /^Carrinho ·/ }).textContent).toBe("Carrinho · 1 itemR$ 12,00");
    expect(screen.queryByRole("button", { name: "Mais um Pudim" })).toBeNull();
    expect(screen.getByText("Esgotado hoje")).toBeTruthy();
  });

  it("busca sem acento", () => {
    screenWith(vi.fn());
    fireEvent.change(screen.getByLabelText("Buscar no cardápio"), { target: { value: "pure" } });
    expect(screen.getByText("Purê de batata")).toBeTruthy();
    expect(screen.queryByText("Chope")).toBeNull();
    fireEvent.change(screen.getByLabelText("Buscar no cardápio"), { target: { value: "xis" } });
    expect(screen.getByText("Nada com esse nome.")).toBeTruthy();
  });

  it("tela do prato com observação para a cozinha", () => {
    screenWith(vi.fn());
    fireEvent.click(screen.getByRole("button", { name: "Ver Purê de batata" }));
    fireEvent.change(screen.getByLabelText("Observação para a cozinha"), { target: { value: "bem quente" } });
    fireEvent.click(screen.getByRole("button", { name: "Adicionar ao pedido" }));
    toCart();
    const cart = screen.getByRole("region", { name: "Carrinho" });
    expect(within(cart).getByText(/bem quente/)).toBeTruthy();
  });

  it("confere e envia: o carrinho esvazia e some do aparelho", async () => {
    const place = vi.fn<PlaceFn>(async () => ({ ok: true, data: sent, at: 1 }));
    screenWith(place);
    fireEvent.click(screen.getByRole("button", { name: "Adicionar Chope" }));
    fireEvent.click(screen.getByRole("button", { name: "Adicionar Chope" }));
    expect(loadCart(localStorage, key, Date.now())?.lines).toHaveLength(1);
    toCart();
    fireEvent.click(screen.getByRole("button", { name: "Enviar pedido" }));
    const dialog = screen.getByRole("dialog", { name: "Conferir: Mesa 12" });
    expect(within(dialog).getByText("2 × Chope")).toBeTruthy();
    await act(async () => fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar" })));
    expect(place).toHaveBeenCalledWith(
      expect.objectContaining({
        tableId: "m12",
        lines: [expect.objectContaining({ recipeId: "chope", quantity: 2 })],
      }),
    );
    expect(screen.getByText("Pedido 5 enviado para a cozinha")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Carrinho ·/ })).toBeNull();
    expect(localStorage.getItem(key)).toBeNull();
  });

  it("resposta não veio: trava, guarda e Enviar de novo usa o mesmo envio", async () => {
    const place = vi
      .fn<PlaceFn>()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce({ ok: true, data: sent, at: 1 });
    screenWith(place);
    fireEvent.click(screen.getByRole("button", { name: "Adicionar Chope" }));
    toCart();
    fireEvent.click(screen.getByRole("button", { name: "Enviar pedido" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Confirmar" })));
    expect(screen.getByText(UNCERTAIN_TEXT)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Mais um Chope" }) as HTMLButtonElement).disabled).toBe(true);
    expect(loadCart(localStorage, key, Date.now())?.send.state).toBe("uncertain");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Enviar de novo" })));
    const [first, second] = place.mock.calls.map(
      (c) => (c[0] as { clientRequestId: string }).clientRequestId,
    );
    expect(second).toBe(first);
    expect(screen.getByText("Pedido 5 enviado para a cozinha")).toBeTruthy();
  });

  it("carrinho travado volta travado ao abrir a mesa de novo", () => {
    const line = {
      key: "chope",
      productId: "chope",
      name: "Chope",
      basePrice: "12.00",
      quantity: 1,
      addons: [],
      removals: [],
    };
    saveCart(localStorage, key, {
      lines: [line],
      clientRequestId: "c1",
      tabIdSeen: null,
      savedAt: Date.now(),
      send: { state: "uncertain", pendingSince: Date.now() },
    });
    screenWith(vi.fn());
    expect(screen.getByText(UNCERTAIN_TEXT)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ver carrinho" }));
    expect(screen.getByRole("button", { name: "Enviar de novo" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ver Pedidos da mesa" })).toBeTruthy();
  });

  it("recusado: o carrinho continua e mostra o motivo", async () => {
    const place = vi.fn<PlaceFn>(async () => ({
      ok: false,
      error: { code: "STAFF_TABLE_INACTIVE", message: "A Mesa 12 foi inativada. Fale com o gerente." },
      at: 1,
    }));
    screenWith(place);
    fireEvent.click(screen.getByRole("button", { name: "Adicionar Chope" }));
    toCart();
    fireEvent.click(screen.getByRole("button", { name: "Enviar pedido" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Confirmar" })));
    expect(screen.getByText("A Mesa 12 foi inativada. Fale com o gerente.")).toBeTruthy();
    expect(screen.getByLabelText("Quantidade de Chope").textContent).toBe("1");
    expect((screen.getByRole("button", { name: "Enviar pedido" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("sem rede: não envia", () => {
    vi.stubGlobal("navigator", { onLine: false });
    const place = vi.fn<PlaceFn>();
    screenWith(place);
    fireEvent.click(screen.getByRole("button", { name: "Adicionar Chope" }));
    toCart();
    fireEvent.click(screen.getByRole("button", { name: "Enviar pedido" }));
    expect(screen.getByText("Sem conexão. O pedido não foi enviado.")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(place).not.toHaveBeenCalled();
  });

  it("aviso de pedido parecido: Lançar mesmo assim", () => {
    const orders: TableOrdersView = {
      table: { id: "m12", name: "12" },
      tab: {
        id: "t",
        subtotal: "12.00",
        serviceCharge: "1.20",
        total: "13.20",
        paid: "0.00",
        remaining: "13.20",
      },
      orders: [
        {
          id: "o1",
          number: 4,
          submittedAt: new Date(Date.now() - 60_000).toISOString(),
          source: "STAFF",
          placedById: "maria",
          placedByName: "Maria",
          status: "RECEIVED",
          total: "12.00",
          version: 1,
          canCancel: false,
          canDeliver: false,
          lines: [
            {
              quantity: 1,
              productName: "Chope",
              changes: [],
              kitchenNote: null,
              again: { recipeId: "chope", quantity: 1, addons: [], removals: [], kitchenNote: null },
            },
          ],
        },
      ],
    };
    screenWith(vi.fn(), { orders });
    fireEvent.click(screen.getByRole("button", { name: "Adicionar Chope" }));
    toCart();
    fireEvent.click(screen.getByRole("button", { name: "Enviar pedido" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/Maria lançou 1 Chope nesta mesa há 1 min/)).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Lançar mesmo assim" })).toBeTruthy();
  });

  it("Pedidos da mesa: Pedir de novo põe no carrinho; esgotado fica de fora com aviso", () => {
    const orders: TableOrdersView = {
      table: { id: "m12", name: "12" },
      tab: {
        id: "t",
        subtotal: "21.00",
        serviceCharge: "2.10",
        total: "23.10",
        paid: "0.00",
        remaining: "23.10",
      },
      orders: [
        {
          id: "o1",
          number: 4,
          submittedAt: new Date(Date.now() - 30 * 60_000).toISOString(),
          source: "QR",
          placedById: null,
          placedByName: null,
          status: "DELIVERED",
          total: "21.00",
          version: 3,
          canCancel: false,
          canDeliver: false,
          lines: [
            {
              quantity: 1,
              productName: "Chope",
              changes: [],
              kitchenNote: null,
              again: { recipeId: "chope", quantity: 1, addons: [], removals: [], kitchenNote: null },
            },
            {
              quantity: 1,
              productName: "Pudim",
              changes: [],
              kitchenNote: null,
              again: { recipeId: "pudim", quantity: 1, addons: [], removals: [], kitchenNote: null },
            },
          ],
        },
      ],
    };
    screenWith(vi.fn(), { orders, initialView: "orders" });
    expect(screen.getByText("Total da conta")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ver conta" }).getAttribute("href")).toBe("/caixa/t");
    fireEvent.click(screen.getByRole("button", { name: "Pedir de novo o pedido 4" }));
    const cart = screen.getByRole("region", { name: "Carrinho" });
    expect(within(cart).getByLabelText("Quantidade de Chope").textContent).toBe("1");
    expect(within(cart).getByText("Pudim está esgotado hoje e não entrou.")).toBeTruthy();
  });
});

describe("mesa no Lançar pedido: caminhos de volta e recusas (spec 015)", () => {
  const refused = (code: ErrorCode, message: string, details: Record<string, unknown> = {}) =>
    vi.fn<PlaceFn>(async () => ({ ok: false, error: { code, message, details }, at: 1 }));
  const sendWith = async (place: PlaceFn) => {
    screenWith(place);
    fireEvent.click(screen.getByRole("button", { name: "Adicionar Chope" }));
    toCart();
    fireEvent.click(screen.getByRole("button", { name: "Enviar pedido" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Confirmar" })));
  };

  it("no servidor mostra só que está abrindo a mesa", async () => {
    const { renderToString } = await import("react-dom/server");
    const html = renderToString(
      <TableScreen
        menu={menu}
        orders={noOrders}
        restaurantId="r1"
        userId="joao"
        timezone="America/Sao_Paulo"
        serverNow={new Date().toISOString()}
        place={vi.fn()}
        deliver={noop}
        cancel={noop}
      />,
    );
    expect(html).toContain("Abrindo a Mesa 12");
  });

  it("carrinho: + e − na linha, Limpar; Voltar no Conferir; abas", () => {
    screenWith(vi.fn());
    fireEvent.click(screen.getByRole("button", { name: "Adicionar Chope" }));
    toCart();
    fireEvent.click(screen.getByRole("button", { name: "Mais um Chope" }));
    expect(screen.getByLabelText("Quantidade de Chope").textContent).toBe("2");
    fireEvent.click(screen.getByRole("button", { name: "Menos um Chope" }));
    expect(screen.getByLabelText("Quantidade de Chope").textContent).toBe("1");
    fireEvent.click(screen.getByRole("button", { name: "Enviar pedido" }));
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Limpar" }));
    expect(screen.getByText("Nada no carrinho ainda.")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Pedidos da mesa" }));
    expect(screen.getByText("Nenhum pedido aberto nesta mesa.")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Cardápio" }));
    expect(screen.getByLabelText("Buscar no cardápio")).toBeTruthy();
  });

  it("na Lista, tocar no nome abre a tela do prato; Voltar fecha", () => {
    screenWith(vi.fn());
    fireEvent.click(screen.getByRole("button", { name: "Lista" }));
    fireEvent.click(screen.getByRole("button", { name: /^Purê de batata/ }));
    expect(screen.getByLabelText("Observação para a cozinha")).toBeTruthy();
  });

  it("a tela se atualiza com a tela do prato aberta: o adicional que saiu some e não vai no pedido", () => {
    // Revalidação da A3.3: com a tela do prato aberta, o "Bacon extra" de um item inativado ficava
    // oferecido mesmo depois de a tela se atualizar, até fechar e abrir o prato.
    const bacon = { id: "bacon", name: "Bacon", price: "4.00", maxTimes: 2 };
    const withAddons = (addons: (typeof bacon)[]): StaffMenuView => ({
      ...menu,
      sections: [
        {
          ...menu.sections[0]!,
          products: menu.sections[0]!.products.map((p) => (p.id === "pure" ? { ...p, addons } : p)),
        },
      ],
    });
    const props = {
      orders: noOrders,
      restaurantId: "r1",
      userId: "joao",
      timezone: "America/Sao_Paulo",
      serverNow: new Date().toISOString(),
      place: vi.fn<PlaceFn>(),
      deliver: noop,
      cancel: noop,
    };
    const { rerender } = render(<TableScreen menu={withAddons([bacon])} {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "Ver Purê de batata" }));
    fireEvent.change(screen.getByLabelText("Observação para a cozinha"), { target: { value: "bem quente" } });
    fireEvent.click(screen.getByRole("button", { name: "Mais Bacon" }));
    rerender(<TableScreen menu={withAddons([])} {...props} />);
    expect(screen.queryByRole("button", { name: "Mais Bacon" })).toBeNull();
    expect((screen.getByLabelText("Observação para a cozinha") as HTMLTextAreaElement).value).toBe(
      "bem quente",
    );
    fireEvent.click(screen.getByRole("button", { name: "Adicionar ao pedido" }));
    toCart();
    const cart = screen.getByRole("region", { name: "Carrinho" });
    expect(within(cart).queryByText(/Bacon/)).toBeNull();
    expect(within(cart).getByText(/bem quente/)).toBeTruthy();
  });

  it("o prato aberto saiu do cardápio na atualização: a tela do prato continua, sem sumir da mão do garçom", () => {
    const props = {
      orders: noOrders,
      restaurantId: "r1",
      userId: "joao",
      timezone: "America/Sao_Paulo",
      serverNow: new Date().toISOString(),
      place: vi.fn<PlaceFn>(),
      deliver: noop,
      cancel: noop,
    };
    const { rerender } = render(<TableScreen menu={menu} {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "Ver Purê de batata" }));
    const without: StaffMenuView = {
      ...menu,
      sections: [
        { ...menu.sections[0]!, products: menu.sections[0]!.products.filter((p) => p.id !== "pure") },
      ],
    };
    rerender(<TableScreen menu={without} {...props} />);
    // O envio é que recusa o prato que saiu (com o motivo), como com o carrinho.
    expect(screen.getByRole("region", { name: "Purê de batata" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Adicionar ao pedido" })).toBeTruthy();
  });

  it("preço mudou: o carrinho atualiza e avisa", async () => {
    await sendWith(
      refused("PRICE_CHANGED", "O preço mudou.", { prices: [{ recipeId: "chope", price: "14.00" }] }),
    );
    expect(screen.getByTestId("cart-total").textContent).toBe("R$ 14,00");
  });

  it("produto esgotou: sai do carrinho com o aviso", async () => {
    await sendWith(refused("PRODUCT_UNAVAILABLE", "Produto indisponível.", { recipeIds: ["chope"] }));
    expect(screen.getByText("Nada no carrinho ainda.")).toBeTruthy();
  });

  it("sessão vencida: entra de novo e o carrinho continua", async () => {
    await sendWith(refused("UNAUTHENTICATED", "Entre de novo."));
    expect(screen.getByText("Sua sessão venceu. Entre de novo: o carrinho continua aqui.")).toBeTruthy();
    expect(screen.getByLabelText("Quantidade de Chope").textContent).toBe("1");
  });

  it("a rede caiu entre o Conferir e o Confirmar", async () => {
    const place = vi.fn<PlaceFn>();
    screenWith(place);
    fireEvent.click(screen.getByRole("button", { name: "Adicionar Chope" }));
    toCart();
    fireEvent.click(screen.getByRole("button", { name: "Enviar pedido" }));
    vi.stubGlobal("navigator", { onLine: false });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Confirmar" })));
    expect(screen.getByText("Sem conexão. O pedido não foi enviado.")).toBeTruthy();
    expect(place).not.toHaveBeenCalled();
  });

  it("conta anterior fechada: o pedido abriu outra", async () => {
    await sendWith(
      vi.fn<PlaceFn>(async () => ({ ok: true, data: { ...sent, previousTabClosed: true }, at: 1 })),
    );
    expect(screen.getByText(/A conta anterior desta mesa foi fechada/)).toBeTruthy();
  });

  it("armazenamento bloqueado: o modo vale só nesta tela", () => {
    const getItem = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("bloqueado");
    });
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("bloqueado");
    });
    screenWith(vi.fn());
    fireEvent.click(screen.getByRole("button", { name: "Lista" }));
    expect(screen.getByRole("button", { name: "Lista" }).getAttribute("aria-pressed")).toBe("true");
    getItem.mockRestore();
    setItem.mockRestore();
  });
});

describe("mesa no Lançar pedido: mais caminhos (spec 015)", () => {
  const refusedWith = (code: ErrorCode, message: string) =>
    vi.fn<PlaceFn>(async () => ({ ok: false, error: { code, message, details: {} }, at: 1 }));
  const send = async (place: PlaceFn) => {
    fireEvent.click(screen.getByRole("button", { name: "Adicionar Chope" }));
    toCart();
    fireEvent.click(screen.getByRole("button", { name: "Enviar pedido" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Confirmar" })));
    return place;
  };

  it("recusa sem nada para mudar no carrinho mostra a mensagem do servidor", async () => {
    for (const code of ["PRICE_CHANGED", "OPTION_UNAVAILABLE"] as const) {
      const place = refusedWith(code, `Recusado: ${code}`);
      screenWith(place);
      await send(place);
      expect(screen.getByText(`Recusado: ${code}`)).toBeTruthy();
      cleanup();
      localStorage.clear();
    }
  });

  it("travado: Ver Pedidos da mesa; a tela do prato não muda o carrinho e Voltar ao cardápio fecha", () => {
    const line = {
      key: "chope",
      productId: "chope",
      name: "Chope",
      basePrice: "12.00",
      quantity: 1,
      addons: [],
      removals: [],
    };
    saveCart(localStorage, key, {
      lines: [line],
      clientRequestId: "c1",
      tabIdSeen: null,
      savedAt: Date.now(),
      send: { state: "uncertain", pendingSince: Date.now() },
    });
    screenWith(vi.fn());
    fireEvent.click(screen.getByRole("button", { name: "Ver Purê de batata" }));
    fireEvent.click(screen.getByRole("button", { name: "Adicionar ao pedido" }));
    fireEvent.click(screen.getByRole("button", { name: "Ver carrinho" }));
    expect(screen.queryByText("Purê de batata")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ver Pedidos da mesa" }));
    expect(screen.getByRole("tab", { name: "Pedidos da mesa" }).getAttribute("aria-selected")).toBe("true");
    fireEvent.click(screen.getByRole("tab", { name: "Cardápio" }));
    fireEvent.click(screen.getByRole("button", { name: "Ver Purê de batata" }));
    fireEvent.click(screen.getByRole("button", { name: "Voltar ao cardápio" }));
    expect(screen.getByLabelText("Buscar no cardápio")).toBeTruthy();
  });

  it("lembra o modo Lista e mostra os títulos das seções", () => {
    localStorage.setItem("garcom:modo", "lista");
    screenWith(vi.fn(), {
      menu: {
        ...menu,
        showSectionTitles: true,
        sections: [{ ...menu.sections[0]!, id: "beb", name: "Bebidas" }],
      },
    });
    expect(screen.getByRole("button", { name: "Lista" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("heading", { name: "Bebidas" })).toBeTruthy();
  });
});

describe("mesa no Lançar pedido no modo Comanda (spec 021, US3)", () => {
  const cardMenu: StaffMenuView = { ...menu, cards: [] };
  const card45 = { number: 45, label: "Comanda 045", tabId: "t45" };
  const peeked = () => vi.fn<PeekFn>(async () => ({ ok: true, data: card45, at: 1 }));
  const onCard = { ...sent, cardLabel: "Comanda 045" };
  const sentWith = (data = onCard) => vi.fn<PlaceFn>(async () => ({ ok: true, data, at: 1 }));
  /** A leitura da comanda chega por `import()` (validação da 021, B8.1): a tela espera por ela. */
  const step = () => screen.findByRole("dialog", { name: "Leia a comanda do cliente" });
  const sendOrder = () =>
    act(async () => fireEvent.click(screen.getByRole("button", { name: "Enviar pedido" })));

  /** Chope no carrinho, Enviar pedido e a Comanda 045 pelo número. */
  const toConfirm = async (place: PlaceFn, peek: PeekFn = peeked()) => {
    screenWith(place, { menu: cardMenu, peek });
    fireEvent.click(screen.getByRole("button", { name: "Adicionar Chope" }));
    toCart();
    await sendOrder();
    const reading = await step();
    fireEvent.change(within(reading).getByLabelText("Número da comanda"), { target: { value: "45" } });
    await act(async () => fireEvent.click(within(reading).getByRole("button", { name: "Usar o número" })));
  };
  const confirm = () => act(async () => fireEvent.click(screen.getByRole("button", { name: "Confirmar" })));

  it('Enviar pede a comanda; o Conferir diz "Mesa 12 · Comanda 045" e o pedido vai na comanda', async () => {
    const place = sentWith();
    await toConfirm(place);
    expect(screen.queryByRole("dialog", { name: "Leia a comanda do cliente" })).toBeNull();
    const dialog = screen.getByRole("dialog", { name: "Conferir: Mesa 12 · Comanda 045" });
    expect(within(dialog).getByRole("heading").textContent).toBe("Conferir: Mesa 12 · Comanda 045");
    await confirm();
    expect(place).toHaveBeenCalledWith(
      expect.objectContaining({ tableId: "m12", card: { number: 45 }, tabIdSeen: "t45" }),
    );
    expect(screen.getByText("Mesa 12 · Comanda 045 · R$ 24,00")).toBeTruthy();
    expect(localStorage.getItem(key)).toBeNull();
  });

  it("escolhe uma das comandas que já pediram nesta mesa, sem ler", async () => {
    const peek = peeked();
    const place = sentWith({ ...sent, cardLabel: "Comanda 046" });
    screenWith(place, {
      menu: { ...menu, cards: [{ number: 46, label: "Comanda 046", tabId: "t46", total: "12.00" }] },
      peek,
    });
    fireEvent.click(screen.getByRole("button", { name: "Adicionar Chope" }));
    toCart();
    await sendOrder();
    fireEvent.click(within(await step()).getByRole("button", { name: "Comanda 046 · R$ 12,00" }));
    expect(screen.getByRole("dialog", { name: "Conferir: Mesa 12 · Comanda 046" })).toBeTruthy();
    await confirm();
    expect(place).toHaveBeenCalledWith(expect.objectContaining({ card: { number: 46 }, tabIdSeen: "t46" }));
    expect(peek).not.toHaveBeenCalled();
  });

  it("Voltar da comanda ou do Conferir: o carrinho continua e o próximo envio pede a comanda de novo", async () => {
    const place = sentWith();
    await toConfirm(place);
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await sendOrder();
    fireEvent.click(within(await step()).getByRole("button", { name: "Voltar ao carrinho" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByLabelText("Quantidade de Chope").textContent).toBe("1");
    await sendOrder();
    expect(await step()).toBeTruthy();
    expect(place).not.toHaveBeenCalled();
  });

  it("comanda recusada no envio: o carrinho continua com o motivo e o próximo envio pede a comanda", async () => {
    const place = vi.fn<PlaceFn>(async () => ({
      ok: false,
      error: {
        code: "CARD_INACTIVE",
        message: "Comanda 045 inativa. Use outra comanda.",
        details: { number: 45 },
      },
      at: 1,
    }));
    await toConfirm(place);
    await confirm();
    expect(screen.getByText("Comanda 045 inativa. Use outra comanda.")).toBeTruthy();
    expect(screen.getByLabelText("Quantidade de Chope").textContent).toBe("1");
    expect(loadCart(localStorage, key, Date.now())?.card).toBeNull();
    await sendOrder();
    expect(await step()).toBeTruthy();
  });

  it("resposta não veio: a comanda fica guardada e Enviar de novo usa a mesma comanda e o mesmo envio", async () => {
    const place = vi
      .fn<PlaceFn>()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce({ ok: true, data: onCard, at: 1 });
    await toConfirm(place);
    await confirm();
    expect(loadCart(localStorage, key, Date.now())?.card).toEqual(card45);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Enviar de novo" })));
    const [first, second] = place.mock.calls.map((c) => c[0]);
    expect(second).toEqual(first);
    expect(second).toMatchObject({ card: { number: 45 } });
    expect(screen.getByText("Mesa 12 · Comanda 045 · R$ 24,00")).toBeTruthy();
  });

  it("carrinho travado com a comanda volta ao abrir a mesa de novo e envia nela", async () => {
    saveCart(localStorage, key, {
      lines: [
        {
          key: "chope",
          productId: "chope",
          name: "Chope",
          basePrice: "12.00",
          quantity: 1,
          addons: [],
          removals: [],
        },
      ],
      clientRequestId: "c1",
      tabIdSeen: "t45",
      card: card45,
      savedAt: Date.now(),
      send: { state: "uncertain", pendingSince: Date.now() },
    });
    const place = sentWith();
    screenWith(place, { menu: cardMenu, peek: peeked() });
    fireEvent.click(screen.getByRole("button", { name: "Ver carrinho" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Enviar de novo" })));
    expect(place).toHaveBeenCalledWith(
      expect.objectContaining({ clientRequestId: "c1", card: { number: 45 }, tabIdSeen: "t45" }),
    );
  });

  it("a conta anterior da comanda fechou: o pedido abriu outra e avisa", async () => {
    await toConfirm(sentWith({ ...onCard, previousTabClosed: true }));
    await confirm();
    expect(
      screen.getByText("A conta anterior desta comanda foi fechada. Este pedido abriu uma conta nova."),
    ).toBeTruthy();
  });

  // Validação B1.6: restaurante no modo Comanda sem nenhuma comanda; nada para ler nem digitar. O
  // motivo vem pronto do servidor (validação da 021, B8.1), sem o catálogo de mensagens na tela.
  it("sem nenhuma comanda no restaurante: Enviar diz o motivo, não abre a leitura e o carrinho fica", () => {
    const peek = peeked();
    const noCardsMessage =
      "O restaurante ainda não tem comandas, então nenhum pedido entra. Chame o gerente para criar as comandas.";
    screenWith(vi.fn(), { menu: { ...cardMenu, noCards: true }, peek, noCardsMessage });
    fireEvent.click(screen.getByRole("button", { name: "Adicionar Chope" }));
    toCart();
    fireEvent.click(screen.getByRole("button", { name: "Enviar pedido" }));
    expect(screen.getByText(noCardsMessage)).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(peek).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Enviar pedido" })).toBeTruthy();
  });

  it("sem rede: nem pede a comanda", () => {
    vi.stubGlobal("navigator", { onLine: false });
    screenWith(vi.fn(), { menu: cardMenu, peek: peeked() });
    fireEvent.click(screen.getByRole("button", { name: "Adicionar Chope" }));
    toCart();
    fireEvent.click(screen.getByRole("button", { name: "Enviar pedido" }));
    expect(screen.getByText("Sem conexão. O pedido não foi enviado.")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { TabDetail, type TabDetailView } from "./tab-detail";

afterEach(cleanup);

const tab = (over: Partial<TabDetailView> = {}): TabDetailView => ({
  id: "t12",
  tableName: "12",
  status: "OPEN",
  openedAt: "2026-11-11T20:25:00.000Z",
  closedAt: null,
  closedByName: null,
  orders: [
    {
      id: "o7",
      number: 7,
      status: "DELIVERED",
      cancelReason: null,
      cancelNote: null,
      total: "68.00",
      lines: [
        {
          quantity: 2,
          productName: "X-Burger",
          unitPrice: "34.00",
          changes: ["+ 2 Fatia de queijo", "SEM cebola"],
        },
      ],
    },
    {
      id: "o8",
      number: 8,
      status: "READY",
      cancelReason: null,
      cancelNote: null,
      total: "9.00",
      lines: [{ quantity: 1, productName: "Suco", unitPrice: "9.00", changes: [] }],
    },
    {
      id: "o9",
      number: 9,
      status: "CANCELLED",
      cancelReason: "CUSTOMER_GAVE_UP",
      cancelNote: null,
      total: "9.00",
      lines: [{ quantity: 1, productName: "Suco", unitPrice: "9.00", changes: [] }],
    },
  ],
  subtotal: "77.00",
  serviceRate: "10",
  serviceWaived: false,
  serviceCharge: "7.70",
  total: "84.70",
  paid: "0.00",
  remaining: "84.70",
  pendingOrders: 1,
  blockers: ["REMAINING_NOT_ZERO", "PENDING_ORDERS"],
  payments: [],
  events: [{ kind: "OPENED", reason: null, userName: null, at: "2026-11-11T20:25:00.000Z" }],
  ...over,
});

const summary = () =>
  within(screen.getByRole("region", { name: "Total da conta" }))
    .getAllByRole("row")
    .map((r) => r.textContent);

describe("conta da mesa (spec 011, US1)", () => {
  it("linhas com as mudanças do cliente e o preço", () => {
    render(<TabDetail tab={tab()} timezone="America/Sao_Paulo" />);
    const order = screen.getByRole("article", { name: "Pedido 7" });
    expect(within(order).getByText("2 × X-Burger")).toBeTruthy();
    expect(within(order).getByText("+ 2 Fatia de queijo")).toBeTruthy();
    expect(within(order).getByText("SEM").parentElement?.textContent).toBe("SEM cebola");
    expect(within(order).getByText("R$ 68,00")).toBeTruthy();
  });

  it("cada pedido diz quem lançou e mostra a observação (spec 015)", () => {
    const [o7, o8, o9] = tab().orders;
    render(
      <TabDetail
        tab={tab({
          orders: [
            {
              ...o7!,
              source: "STAFF",
              placedByName: "João",
              lines: [{ ...o7!.lines[0]!, kitchenNote: "bem passado" }],
            },
            { ...o8!, source: "QR", placedByName: null },
            o9!,
          ],
        })}
        timezone="America/Sao_Paulo"
      />,
    );
    const seven = screen.getByRole("article", { name: "Pedido 7" });
    expect(within(seven).getByText("João")).toBeTruthy();
    expect(within(seven).getByText(/bem passado/)).toBeTruthy();
    expect(within(screen.getByRole("article", { name: "Pedido 8" })).getByText("QR code")).toBeTruthy();
  });

  it("pedido não entregue mostra a situação; cancelado vem riscado, com o motivo, fora do total", () => {
    render(<TabDetail tab={tab()} timezone="America/Sao_Paulo" />);
    expect(within(screen.getByRole("article", { name: "Pedido 8" })).getByText("Pronto")).toBeTruthy();
    const cancelled = screen.getByRole("article", { name: "Pedido 9 (cancelado)" });
    expect(within(cancelled).getByText("Cancelado: Cliente desistiu")).toBeTruthy();
    expect(cancelled.querySelector("del")?.textContent).toContain("R$ 9,00");
    expect(screen.getByText("1 pedido ainda não foi entregue")).toBeTruthy();
  });

  it("subtotal, serviço com a porcentagem, total, pago e falta", () => {
    render(<TabDetail tab={tab()} timezone="America/Sao_Paulo" />);
    expect(summary()).toEqual([
      "SubtotalR$ 77,00",
      "Serviço 10%R$ 7,70",
      "TotalR$ 84,70",
      "PagoR$ 0,00",
      "FaltaR$ 84,70",
    ]);
  });

  it("taxa tirada aparece como tirada; restaurante sem taxa não mostra a linha", () => {
    render(
      <TabDetail
        tab={tab({ serviceWaived: true, serviceCharge: "0.00", total: "77.00" })}
        timezone="America/Sao_Paulo"
      />,
    );
    expect(summary()[1]).toBe("Serviço 10% (tirado)R$ 0,00");
    cleanup();
    render(
      <TabDetail
        tab={tab({ serviceRate: null, serviceCharge: "0.00", total: "77.00" })}
        timezone="America/Sao_Paulo"
      />,
    );
    expect(summary().some((r) => r?.startsWith("Serviço"))).toBe(false);
  });

  it("pago a mais (pedido cancelado depois de pago) diz quanto e o que fazer", () => {
    render(<TabDetail tab={tab({ paid: "86.00", remaining: "-1.30" })} timezone="America/Sao_Paulo" />);
    expect(summary()[4]).toBe("Pago a maisR$ 1,30");
    expect(screen.getByText("Tire um pagamento e lance de novo com o valor certo.")).toBeTruthy();
  });

  it("conta fechada mostra quem fechou e quando", () => {
    render(
      <TabDetail
        tab={tab({
          status: "CLOSED",
          closedAt: "2026-11-11T21:10:00.000Z",
          closedByName: "Caixa Carla",
          blockers: [],
        })}
        timezone="America/Sao_Paulo"
      />,
    );
    expect(screen.getByText("Fechada às 18:10 por Caixa Carla")).toBeTruthy();
  });

  it("fechada em outro dia diz a data; sem nome, só a hora", () => {
    render(
      <TabDetail
        tab={tab({ status: "CLOSED", closedAt: "2026-11-12T04:05:00.000Z", blockers: [] })}
        timezone="America/Sao_Paulo"
      />,
    );
    expect(screen.getByText("Fechada em 12/11/2026 às 01:05")).toBeTruthy();
  });

  it("histórico em ordem, com hora, o que aconteceu e quem fez", () => {
    const at = "2026-11-11T21:00:00.000Z";
    render(
      <TabDetail
        tab={tab({
          events: [
            { kind: "OPENED", reason: null, userName: null, at: "2026-11-11T20:25:00.000Z" },
            {
              kind: "PAYMENT_ADDED",
              reason: null,
              details: { amount: "50.00", method: "PIX" },
              userName: "Carla",
              at,
            },
            {
              kind: "PAYMENT_REMOVED",
              reason: null,
              details: { amount: "50.00", method: "CASH" },
              userName: "Carla",
              at,
            },
            { kind: "SERVICE_WAIVED", reason: null, userName: "Carla", at },
            { kind: "SERVICE_RESTORED", reason: null, userName: "Carla", at },
            { kind: "CLOSED", reason: null, details: { total: "84.70" }, userName: "Carla", at },
            { kind: "REOPENED", reason: "Cobrou errado", userName: "Gerente Gil", at },
            { kind: "OUTRO", reason: null, userName: "Carla", at },
          ],
        })}
        timezone="America/Sao_Paulo"
      />,
    );
    const history = screen.getByText("Histórico da conta").parentElement!;
    expect(
      within(history)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual([
      "17:25 · Conta aberta pelo primeiro pedido · Cliente pelo QR code",
      "18:00 · Pagamento lançado: R$ 50,00, Pix · Carla",
      "18:00 · Pagamento tirado: R$ 50,00, Dinheiro · Carla",
      "18:00 · Taxa de serviço tirada · Carla",
      "18:00 · Taxa de serviço posta de volta · Carla",
      "18:00 · Conta fechada: R$ 84,70 · Carla",
      "18:00 · Conta reaberta. Motivo: Cobrou errado · Gerente Gil",
      "18:00 · OUTRO · Carla",
    ]);
  });

  it("conta aberta pelo tablet diz o tablet, não o QR code (ensaio de um dia inteiro)", () => {
    const at = "2026-11-11T20:25:00.000Z";
    render(
      <TabDetail
        tab={tab({
          events: [
            {
              kind: "OPENED",
              reason: null,
              details: { orderId: "o1", source: "TABLET" },
              userName: null,
              at,
            },
          ],
        })}
        timezone="America/Sao_Paulo"
      />,
    );
    const history = screen.getByText("Histórico da conta").parentElement!;
    expect(within(history).getByRole("listitem").textContent).toBe(
      "17:25 · Conta aberta pelo primeiro pedido · Tablet da mesa",
    );
  });
});

describe("conta da comanda: a origem de cada pedido (spec 021, FR-006)", () => {
  it("cada pedido diz a mesa e a comanda, ou que veio do celular", () => {
    const [o7, o8, o9] = tab().orders;
    render(
      <TabDetail
        tab={tab({
          tableName: null,
          cardNumber: 45,
          orders: [
            { ...o7!, source: "STAFF", placedByName: "João", place: "Mesa 12 · Comanda 045" },
            { ...o8!, source: "TABLET", placedByName: null, place: "Mesa 3 · tablet · Comanda 045" },
            { ...o9!, source: "QR", placedByName: null, place: "Comanda 045 · celular" },
          ],
        })}
        timezone="America/Sao_Paulo"
      />,
    );
    const place = (name: string) =>
      within(screen.getByRole("article", { name })).getByText(/Comanda/).textContent;
    expect(place("Pedido 7")).toBe("Mesa 12 · Comanda 045");
    expect(place("Pedido 8")).toBe("Mesa 3 · tablet · Comanda 045");
    expect(place("Pedido 9 (cancelado)")).toBe("Comanda 045 · celular");
  });

  it("na conta da mesa, o pedido não repete a mesa", () => {
    const [o7] = tab().orders;
    render(
      <TabDetail
        tab={tab({ orders: [{ ...o7!, source: "STAFF", placedByName: "João" }] })}
        timezone="America/Sao_Paulo"
      />,
    );
    expect(within(screen.getByRole("article", { name: "Pedido 7" })).queryByText(/Mesa/)).toBeNull();
  });
});

describe("conta da mesa: casos raros (spec 018, US1)", () => {
  it("cancelado com observação; detalhe faltando no histórico não quebra a tela", () => {
    render(
      <TabDetail
        tab={tab({
          orders: [
            {
              id: "o9",
              number: 9,
              status: "CANCELLED",
              cancelReason: "OTHER",
              cancelNote: "pediu outro",
              total: "9.00",
              lines: [{ quantity: 1, productName: "Suco", unitPrice: "9.00", changes: [] }],
            },
          ],
          events: [
            { kind: "PAYMENT_ADDED", reason: null, userName: "Carla", at: "2026-11-11T21:00:00.000Z" },
            {
              kind: "PAYMENT_REMOVED",
              reason: null,
              details: { amount: 50, method: "CHEQUE" },
              userName: "Carla",
              at: "2026-11-11T21:00:00.000Z",
            },
            { kind: "REOPENED", reason: null, userName: "Gil", at: "2026-11-11T21:00:00.000Z" },
          ],
        })}
        timezone="America/Sao_Paulo"
      />,
    );
    expect(screen.getByText(/^Cancelado: .+ \(pediu outro\)$/)).toBeTruthy();
    const history = screen.getByText("Histórico da conta").parentElement!;
    expect(
      within(history)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual([
      "18:00 · Pagamento lançado: ,  · Carla",
      "18:00 · Pagamento tirado: ,  · Carla",
      "18:00 · Conta reaberta. Motivo:  · Gil",
    ]);
  });
});

describe("desconto e cortesia na conta (spec 024)", () => {
  const withReductions = (over: Partial<TabDetailView> = {}) =>
    tab({
      courtesy: "9.00",
      discount: "6.80",
      courtesies: [{ id: "c1", orderId: "o8", line: 0, quantity: 1, amount: "9.00", reason: "Demora" }],
      discountRule: { kind: "PERCENT", value: "10.00", reason: "Cliente da casa" },
      serviceCharge: "6.12",
      total: "67.32",
      remaining: "67.32",
      ...over,
    });

  it("cortesias e desconto entre o subtotal e o serviço", () => {
    render(<TabDetail tab={withReductions()} timezone="America/Sao_Paulo" />);
    expect(summary()).toEqual([
      "SubtotalR$ 77,00",
      "Cortesias−R$ 9,00",
      "Desconto 10%−R$ 6,80",
      "Serviço 10%R$ 6,12",
      "TotalR$ 67,32",
      "PagoR$ 0,00",
      "FaltaR$ 67,32",
    ]);
  });

  it("desconto em R$ não repete a porcentagem; sem cortesia nem desconto, as linhas somem", () => {
    render(
      <TabDetail
        tab={withReductions({
          courtesy: "0.00",
          courtesies: [],
          discountRule: { kind: "AMOUNT", value: "6.80", reason: "x" },
        })}
        timezone="America/Sao_Paulo"
      />,
    );
    expect(summary()[1]).toBe("Desconto−R$ 6,80");
    cleanup();
    render(<TabDetail tab={tab()} timezone="America/Sao_Paulo" />);
    expect(summary()[1]).toBe("Serviço 10%R$ 7,70");
  });

  it("a linha com cortesia diz quantas e o motivo; com ações, cada linha de pedido não cancelado tem Cortesia", () => {
    const action = async () => null;
    render(
      <TabDetail
        tab={withReductions()}
        timezone="America/Sao_Paulo"
        courtesyActions={{ give: action, remove: action, version: 3 }}
      />,
    );
    const juice = screen.getByRole("article", { name: "Pedido 8" });
    expect(within(juice).getByText("Cortesia · 1 de 1 · −R$ 9,00 · Demora")).toBeTruthy();
    expect(within(juice).getByRole("button", { name: "Tirar cortesia: Suco" })).toBeTruthy();
    const burger = screen.getByRole("article", { name: "Pedido 7" });
    expect(within(burger).getByRole("button", { name: "Cortesia: X-Burger" })).toBeTruthy();
    const cancelled = screen.getByRole("article", { name: "Pedido 9 (cancelado)" });
    expect(within(cancelled).queryByRole("button")).toBeNull();
  });

  it("sem ações (conta fechada ou garçom): a cortesia aparece, sem botões", () => {
    render(<TabDetail tab={withReductions()} timezone="America/Sao_Paulo" />);
    expect(screen.getByText("Cortesia · 1 de 1 · −R$ 9,00 · Demora")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("histórico de cortesia e desconto", () => {
    const at = "2026-11-11T21:00:00.000Z";
    render(
      <TabDetail
        tab={tab({
          events: [
            {
              kind: "COURTESY_GIVEN",
              reason: "Demora",
              details: { product: "Suco", quantity: 1, amount: "9.00" },
              userName: "Carla",
              at,
            },
            {
              kind: "COURTESY_REMOVED",
              reason: null,
              details: { product: "Suco", quantity: 1, amount: "9.00" },
              userName: "Carla",
              at,
            },
            {
              kind: "DISCOUNT_SET",
              reason: "Casa",
              details: { kind: "PERCENT", value: "10.00", amount: "7.70" },
              userName: "Ana",
              at,
            },
            {
              kind: "DISCOUNT_SET",
              reason: "Combinado",
              details: { kind: "AMOUNT", value: "5.00", amount: "5.00" },
              userName: "Ana",
              at,
            },
            {
              kind: "DISCOUNT_REMOVED",
              reason: null,
              details: { kind: "AMOUNT", value: "5.00" },
              userName: "Ana",
              at,
            },
          ],
        })}
        timezone="America/Sao_Paulo"
      />,
    );
    const history = screen
      .getAllByRole("listitem")
      .map((li) => li.textContent)
      .filter((t) => t?.startsWith("18:00"));
    expect(history).toEqual([
      "18:00 · Cortesia: 1 × Suco (R$ 9,00). Motivo: Demora · Carla",
      "18:00 · Cortesia tirada: 1 × Suco (R$ 9,00) · Carla",
      "18:00 · Desconto de 10% (R$ 7,70). Motivo: Casa · Ana",
      "18:00 · Desconto de R$ 5,00. Motivo: Combinado · Ana",
      "18:00 · Desconto tirado · Ana",
    ]);
  });
});

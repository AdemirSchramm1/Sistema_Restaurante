// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { QrReaderProps } from "@/components/qr-reader/qr-reader";
import type { AccessOrderView } from "@/application/ordering/menu";
import { TabletCardOrders, type ListCardOrdersFn } from "./tablet-card-orders";
import { CARD_STEP_SECONDS } from "./card-step-seconds";

/** Spec 021, clarify Q1 (T044): "Pedidos enviados" do tablet no modo Comanda, pela leitura. */

const reader = vi.hoisted(() => ({ props: null as QrReaderProps | null }));
vi.mock("@/components/qr-reader/lazy-qr-reader", () => ({
  LazyQrReader: (props: QrReaderProps) => {
    reader.props = props;
    return <p>câmera ligada</p>;
  },
}));
afterEach(() => {
  cleanup();
  reader.props = null;
  vi.useRealTimers();
});

const CODE = "k".repeat(43);
const order = (number: number, total: string, productName: string): AccessOrderView => ({
  number,
  submittedAt: "2026-11-11T21:00:00.000Z",
  status: "PREPARING",
  total,
  lines: [{ quantity: 1, productName, changes: [] }],
});
const listing = (orders: AccessOrderView[], label = "Comanda 045") =>
  vi.fn<ListCardOrdersFn>().mockResolvedValue({ ok: true, data: { label, orders }, at: 1 });
const tap = () =>
  act(async () => fireEvent.click(screen.getByRole("button", { name: "Ver os pedidos da minha comanda" })));
/** A leitura da comanda chega por `import()` (validação da 021, B8.1): a tela espera por ela. */
const open = async () => {
  await tap();
  return screen.findByRole("heading", { name: "Mostre o QR code da sua comanda para ver os pedidos" });
};
/** Com a leitura já baixada, o relógio falso conta só os 60 s. */
const warmUp = async () => {
  render(<TabletCardOrders list={listing([])} />);
  await open();
  cleanup();
};
const read = () => act(async () => reader.props!.onRead(`https://restaurante.app/c/${CODE}`));

describe("Pedidos enviados no modo Comanda (spec 021, US5-7)", () => {
  it("sem leitura nada aparece: só o pedido para mostrar a comanda", () => {
    render(<TabletCardOrders list={listing([])} />);
    const section = screen.getByRole("region", { name: "Pedidos enviados" });
    expect(within(section).getByRole("heading", { name: "Pedidos enviados" })).toBeTruthy();
    expect(within(section).queryAllByRole("listitem")).toHaveLength(0);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("lida a comanda, mostra só os pedidos da conta aberta dela; Voltar ao cardápio fecha", async () => {
    const list = listing([order(12, "34.00", "X-Burger"), order(9, "18.00", "Suco")]);
    render(<TabletCardOrders list={list} />);
    const title = await open();
    expect(screen.getByRole("dialog", { name: "Leia a sua comanda" }).contains(title)).toBe(true);
    expect(reader.props?.facingMode).toBe("user");
    await read();
    expect(list).toHaveBeenCalledWith({ code: CODE });
    const shown = screen.getByRole("dialog", { name: "Pedidos da Comanda 045" });
    expect(
      within(shown)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual([
      expect.stringContaining("Pedido nº 12"),
      expect.stringContaining("1 × X-Burger"),
      expect.stringContaining("Pedido nº 9"),
      expect.stringContaining("1 × Suco"),
    ]);
    fireEvent.click(within(shown).getByRole("button", { name: "Voltar ao cardápio" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("comanda sem conta aberta: diz que não há pedidos", async () => {
    render(<TabletCardOrders list={listing([], "Comanda 047")} />);
    await open();
    await read();
    const shown = screen.getByRole("dialog", { name: "Pedidos da Comanda 047" });
    expect(within(shown).getByText("Nenhum pedido aberto nesta comanda.")).toBeTruthy();
  });

  it("Voltar ao cardápio na leitura fecha sem perguntar nada", async () => {
    const list = listing([]);
    render(<TabletCardOrders list={list} />);
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Voltar ao cardápio" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(list).not.toHaveBeenCalled();
  });

  it(`${CARD_STEP_SECONDS} s sem toque nos pedidos volta ao cardápio; cada toque conta de novo`, async () => {
    await warmUp();
    vi.useFakeTimers();
    render(<TabletCardOrders list={listing([order(12, "34.00", "X-Burger")])} />);
    await tap();
    await read();
    act(() => vi.advanceTimersByTime(CARD_STEP_SECONDS * 1000 - 1000));
    fireEvent.pointerDown(screen.getByRole("dialog", { name: "Pedidos da Comanda 045" }));
    act(() => vi.advanceTimersByTime(CARD_STEP_SECONDS * 1000 - 1000));
    fireEvent.keyDown(window, { key: "ArrowDown" });
    act(() => vi.advanceTimersByTime(CARD_STEP_SECONDS * 1000 - 1));
    expect(screen.getByRole("dialog", { name: "Pedidos da Comanda 045" })).toBeTruthy();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it(`sem leitura em ${CARD_STEP_SECONDS} s também volta ao cardápio`, async () => {
    await warmUp();
    vi.useFakeTimers();
    render(<TabletCardOrders list={listing([])} />);
    await tap();
    expect(screen.getByRole("dialog", { name: "Leia a sua comanda" })).toBeTruthy();
    act(() => vi.advanceTimersByTime(CARD_STEP_SECONDS * 1000));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

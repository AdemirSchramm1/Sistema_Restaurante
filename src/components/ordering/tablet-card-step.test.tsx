// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { QrReaderProps } from "@/components/qr-reader/qr-reader";
import type { ActionResult } from "@/actions/_session";
import { CARD_STEP_SECONDS } from "./card-step-seconds";
import { TabletCardStep } from "./tablet-card-step";

/** Spec 021, US5-2 e US5-4 (T044): a comanda pela câmera frontal do tablet. */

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
const CARD_URL = `https://restaurante.app/c/${CODE}`;
type Peek = (input: { code: string }) => Promise<ActionResult<{ label: string }>>;
const accepted = () => vi.fn<Peek>().mockResolvedValue({ ok: true, data: { label: "Comanda 045" }, at: 1 });
const read = (text: string) => act(async () => reader.props!.onRead(text));
const camera = () => screen.queryByText("câmera ligada");

function step(check: Peek = accepted()) {
  const onRead = vi.fn();
  const onCancel = vi.fn();
  const view = render(<TabletCardStep check={check} onRead={onRead} onCancel={onCancel} />);
  return { ...view, check, onRead, onCancel };
}

describe("a comanda pela câmera do tablet (spec 021, US5)", () => {
  it("câmera frontal com o pedido para mostrar a comanda; sem número digitado; câmera negada: chame um garçom", () => {
    step();
    expect(
      screen.getByRole("heading", { name: "Mostre o QR code da sua comanda para a câmera" }),
    ).toBeTruthy();
    expect(reader.props).toMatchObject({
      facingMode: "user",
      brief: true,
      fallback: "Chame um garçom.",
      label: "Câmera para ler a comanda",
    });
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("spinbutton")).toBeNull();
  });

  it("a leitura vai ao restaurante e entrega o código e a resposta", async () => {
    const s = step();
    await read(CARD_URL);
    expect(s.check).toHaveBeenCalledWith({ code: CODE });
    expect(s.onRead).toHaveBeenCalledWith(CODE, { label: "Comanda 045" });
  });

  it("QR code que não é de comanda: diz isso e lê de novo, sem perguntar ao restaurante", async () => {
    const s = step();
    await read("https://outro.site/cardapio");
    expect(screen.getByText("Este QR code não é de uma comanda.")).toBeTruthy();
    expect(camera()).toBeNull();
    expect(s.check).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Ler de novo" }));
    expect(camera()).toBeTruthy();
    expect(screen.queryByText("Este QR code não é de uma comanda.")).toBeNull();
  });

  it("comanda recusada: a mensagem do restaurante; sem resposta: tente de novo", async () => {
    const check = vi
      .fn<Peek>()
      .mockResolvedValueOnce({
        ok: false,
        error: { code: "CARD_INACTIVE", message: "Comanda 047 inativa. Use outra comanda." },
        at: 1,
      })
      .mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const s = step(check);
    await read(CARD_URL);
    expect(screen.getByText("Comanda 047 inativa. Use outra comanda.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ler de novo" }));
    await read(CARD_URL);
    expect(screen.getByText("Sem resposta do restaurante. Tente de novo.")).toBeTruthy();
    expect(s.onRead).not.toHaveBeenCalled();
  });

  it("enquanto confere, avisa; quem saiu antes da resposta não recebe a comanda", async () => {
    let answer: (r: ActionResult<{ label: string }>) => void = () => {};
    const check = vi.fn<Peek>(() => new Promise((resolve) => (answer = resolve)));
    const s = step(check);
    await read(CARD_URL);
    expect(screen.getByRole("status").textContent).toBe("Conferindo a comanda…");
    fireEvent.click(screen.getByRole("button", { name: "Voltar ao carrinho" }));
    expect(s.onCancel).toHaveBeenCalledTimes(1);
    s.unmount();
    await act(async () => answer({ ok: true, data: { label: "Comanda 045" }, at: 1 }));
    expect(s.onRead).not.toHaveBeenCalled();
  });

  it(`sem leitura em ${CARD_STEP_SECONDS} s volta para onde estava; Ler de novo conta o tempo outra vez`, async () => {
    vi.useFakeTimers();
    const s = step();
    act(() => vi.advanceTimersByTime(CARD_STEP_SECONDS * 1000 - 1));
    expect(s.onCancel).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(s.onCancel).toHaveBeenCalledTimes(1);
    cleanup();

    const again = step();
    act(() => vi.advanceTimersByTime(30_000));
    await read("não é comanda");
    act(() => vi.advanceTimersByTime(20_000));
    fireEvent.click(screen.getByRole("button", { name: "Ler de novo" }));
    act(() => vi.advanceTimersByTime(CARD_STEP_SECONDS * 1000 - 1));
    expect(again.onCancel).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(again.onCancel).toHaveBeenCalledTimes(1);
  });

  it("enquanto o restaurante confere, o tempo não acaba", async () => {
    vi.useFakeTimers();
    let answer: (r: ActionResult<{ label: string }>) => void = () => {};
    const s = step(vi.fn<Peek>(() => new Promise((resolve) => (answer = resolve))));
    await read(CARD_URL);
    act(() => vi.advanceTimersByTime(CARD_STEP_SECONDS * 2000));
    expect(s.onCancel).not.toHaveBeenCalled();
    await act(async () => answer({ ok: true, data: { label: "Comanda 045" }, at: 1 }));
    expect(s.onRead).toHaveBeenCalledWith(CODE, { label: "Comanda 045" });
  });

  it("o título e o botão de sair mudam com o lugar (Pedidos enviados)", () => {
    render(
      <TabletCardStep
        title="Mostre o QR code da sua comanda para ver os pedidos"
        cancelLabel="Voltar ao cardápio"
        check={accepted()}
        onRead={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(
      screen.getByRole("heading", { name: "Mostre o QR code da sua comanda para ver os pedidos" }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Voltar ao cardápio" })).toBeTruthy();
  });
});

// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { QrReaderProps } from "@/components/qr-reader/qr-reader";
import { CardStep, type PeekFn } from "./card-step";

/** Spec 021, US3-2 e US3-5 (T034): a comanda do envio do garçom. */

/** A câmera falsa: diz como foi aberta e lê `scan.text` ao tocar em "Ler". */
const scan = vi.hoisted(() => ({ text: "" }));
vi.mock("@/components/qr-reader/lazy-qr-reader", () => ({
  LazyQrReader: (p: QrReaderProps) => (
    <div>
      <p>{`Câmera ${p.facingMode}: ${p.label}. ${p.fallback}`}</p>
      <button type="button" onClick={() => p.onRead(scan.text)}>
        Ler
      </button>
    </div>
  ),
}));
afterEach(cleanup);

const code = "Ab3_-".repeat(8) + "xyz";
const card45 = { number: 45, label: "Comanda 045", tabId: "t45" };
const peeked = (data = card45) => vi.fn<PeekFn>(async () => ({ ok: true, data, at: 1 }));
const refused = (message: string) =>
  vi.fn<PeekFn>(async () => ({ ok: false, error: { code: "CARD_INACTIVE", message }, at: 1 }));

function step(peek: PeekFn, over: Partial<Parameters<typeof CardStep>[0]> = {}) {
  const onChoose = vi.fn();
  const onCancel = vi.fn();
  render(<CardStep table="12" cards={[]} peek={peek} onChoose={onChoose} onCancel={onCancel} {...over} />);
  return { onChoose, onCancel, dialog: screen.getByRole("dialog", { name: "Leia a comanda do cliente" }) };
}

const read = async (text: string) => {
  scan.text = text;
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Ler" })));
};

describe("comanda do envio do garçom (spec 021, US3-2)", () => {
  it("abre a câmera traseira e lê o QR code da comanda", async () => {
    const peek = peeked();
    const s = step(peek);
    expect(
      within(s.dialog).getByText(
        "Câmera environment: Câmera para ler a comanda. Digite o número da comanda.",
      ),
    ).toBeTruthy();
    expect(within(s.dialog).getByText("Mesa 12")).toBeTruthy();
    await read(`https://app.exemplo.com.br/c/${code}`);
    expect(peek).toHaveBeenCalledWith({ code });
    expect(s.onChoose).toHaveBeenCalledWith(card45);
  });

  it("QR code que não é de comanda: avisa sem perguntar ao servidor e lê de novo", async () => {
    const peek = peeked();
    step(peek);
    await read("https://app.exemplo.com.br/m/abc");
    expect(screen.getByRole("alert").textContent).toBe("Este QR code não é de uma comanda.");
    expect(peek).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Ler" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ler de novo" }));
    expect(screen.queryByRole("alert")).toBeNull();
    await read(code);
    expect(peek).toHaveBeenCalledWith({ code });
  });

  it("número digitado: confere o formato e pergunta ao servidor", async () => {
    const peek = peeked();
    const s = step(peek);
    const number = screen.getByLabelText("Número da comanda");
    expect(number.getAttribute("inputmode")).toBe("numeric");
    fireEvent.change(number, { target: { value: "abc" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Usar o número" })));
    expect(screen.getByRole("alert").textContent).toBe("Digite o número da comanda, de 1 a 9999.");
    expect(peek).not.toHaveBeenCalled();
    fireEvent.change(number, { target: { value: " 045 " } });
    await act(async () => fireEvent.submit(number.closest("form")!));
    expect(peek).toHaveBeenCalledWith({ number: 45 });
    expect(s.onChoose).toHaveBeenCalledWith(card45);
  });

  it("comanda recusada: mostra o motivo do servidor e continua na etapa", async () => {
    const s = step(refused("Comanda 047 inativa. Use outra comanda."));
    fireEvent.change(screen.getByLabelText("Número da comanda"), { target: { value: "47" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Usar o número" })));
    expect(screen.getByRole("alert").textContent).toBe("Comanda 047 inativa. Use outra comanda.");
    expect(s.onChoose).not.toHaveBeenCalled();
    await read(code);
    expect(screen.getByRole("alert").textContent).toBe("Comanda 047 inativa. Use outra comanda.");
    expect(screen.getByRole("button", { name: "Ler de novo" })).toBeTruthy();
  });

  it("sem resposta do servidor: pede para tentar de novo", async () => {
    for (const peek of [
      vi.fn<PeekFn>(async () => null),
      vi.fn<PeekFn>().mockRejectedValue(new TypeError("x")),
    ]) {
      step(peek);
      fireEvent.change(screen.getByLabelText("Número da comanda"), { target: { value: "45" } });
      await act(async () => fireEvent.click(screen.getByRole("button", { name: "Usar o número" })));
      expect(screen.getByRole("alert").textContent).toBe("Sem resposta do servidor. Tente de novo.");
      cleanup();
    }
  });

  it("enquanto pergunta ao servidor, não pergunta de novo", async () => {
    let answer: (v: Awaited<ReturnType<PeekFn>>) => void = () => undefined;
    const peek = vi.fn<PeekFn>(() => new Promise((resolve) => (answer = resolve)));
    const s = step(peek);
    fireEvent.change(screen.getByLabelText("Número da comanda"), { target: { value: "45" } });
    fireEvent.click(screen.getByRole("button", { name: "Usar o número" }));
    const use = screen.getByRole("button", { name: "Usar o número" }) as HTMLButtonElement;
    expect(use.disabled).toBe(true);
    fireEvent.submit(use.closest("form")!);
    expect(peek).toHaveBeenCalledTimes(1);
    await act(async () => answer({ ok: true, data: card45, at: 1 }));
    expect(s.onChoose).toHaveBeenCalledTimes(1);
  });

  it("as comandas abertas que já pediram nesta mesa, para escolher sem ler", () => {
    const peek = peeked();
    const s = step(peek, {
      cards: [
        { number: 45, label: "Comanda 045", tabId: "t45", total: "64.90" },
        { number: 46, label: "Comanda 046", tabId: "t46", total: "12.00" },
      ],
    });
    const list = within(s.dialog).getByRole("list", { name: "Comandas abertas nesta mesa" });
    fireEvent.click(within(list).getByRole("button", { name: "Comanda 046 · R$ 12,00" }));
    expect(s.onChoose).toHaveBeenCalledWith({ number: 46, label: "Comanda 046", tabId: "t46" });
    expect(peek).not.toHaveBeenCalled();
  });

  it("sem comanda aberta na mesa, não mostra a lista; Voltar sai da etapa", () => {
    const s = step(peeked());
    expect(screen.queryByRole("list")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Voltar ao carrinho" }));
    expect(s.onCancel).toHaveBeenCalled();
  });
});

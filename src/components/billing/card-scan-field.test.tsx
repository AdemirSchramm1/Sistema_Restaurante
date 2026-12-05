// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { QrReaderProps } from "@/components/qr-reader/qr-reader";
import type { ErrorCode } from "@/domain/shared/result";
import { CardScanField, type OpenCardFn } from "./card-scan-field";

/** Spec 021, US4-1 e US4-5 (T040): o campo Ler comanda do Caixa. */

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
/** A ação do servidor vai para a conta (redireciona) quando acha; aqui só responde. */
const going = () => vi.fn<OpenCardFn>(async () => ({ ok: true, data: null, at: 1 }));
const refused = (code: ErrorCode, message: string) =>
  vi.fn<OpenCardFn>(async () => ({ ok: false, error: { code, message }, at: 1 }));

function field(open: OpenCardFn) {
  const onSearch = vi.fn();
  render(<CardScanField open={open} onSearch={onSearch} />);
  return { onSearch, input: screen.getByLabelText("Ler comanda") as HTMLInputElement };
}

/** O leitor USB digita como teclado e termina com Enter. */
const enter = async (input: HTMLInputElement, text: string) => {
  fireEvent.change(input, { target: { value: text } });
  await act(async () => fireEvent.submit(input.closest("form")!));
};

describe("campo Ler comanda do Caixa (spec 021, US4-1)", () => {
  it("tem o foco para o leitor USB; o endereço lido e o Enter abrem a conta, e o campo fica limpo para o próximo cartão", async () => {
    const open = going();
    const { input } = field(open);
    expect(document.activeElement).toBe(input);
    expect(input.getAttribute("autocomplete")).toBe("off");
    // "Comanda", não "cartão": a mesma tela tem as formas Cartão de crédito e Cartão de débito
    // (validação da 021, achado 5). É a descrição do campo, lida junto com ele.
    const hint = document.getElementById(input.getAttribute("aria-describedby") ?? "");
    expect(hint?.textContent).toBe("Passe a comanda no leitor, use a câmera ou digite o número.");
    await enter(input, `https://app.exemplo.com.br/c/${code}`);
    expect(open).toHaveBeenCalledWith({ code });
    expect(input.value).toBe("");
    expect(document.activeElement).toBe(input);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("leitor em inglês num computador ABNT2 (a barra chega como ponto e vírgula) e o código sozinho: lê do mesmo jeito", async () => {
    const open = going();
    const { input } = field(open);
    await enter(input, `https:;;app.exemplo.com.br;c;${code}`);
    await enter(input, code);
    expect(open.mock.calls).toEqual([[{ code }], [{ code }]]);
  });

  it("número digitado, com Enter ou no botão Abrir", async () => {
    const open = going();
    const { input } = field(open);
    // Teclado de números na tela do tablet; o leitor USB é teclado de verdade e digita o endereço.
    expect(input.getAttribute("inputmode")).toBe("numeric");
    await enter(input, " 045 ");
    expect(open).toHaveBeenLastCalledWith({ number: 45 });
    fireEvent.change(input, { target: { value: "46" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Abrir" })));
    expect(open).toHaveBeenLastCalledWith({ number: 46 });
  });

  it("comanda livre, que não existe ou inválida: a mensagem do servidor, e o campo pronto para outra leitura", async () => {
    const open = refused("CARD_FREE", "Comanda 045 sem consumo.");
    const { input } = field(open);
    await enter(input, "45");
    expect(screen.getByRole("alert").textContent).toBe("Comanda 045 sem consumo.");
    expect(input.value).toBe("");
    expect(document.activeElement).toBe(input);
  });

  it("o que não é comanda nem número avisa sem perguntar ao servidor; Enter com o campo vazio não faz nada", async () => {
    const open = going();
    const { input } = field(open);
    await enter(input, "https://app.exemplo.com.br/m/abc");
    expect(screen.getByRole("alert").textContent).toBe("Este QR code não é de uma comanda.");
    await enter(input, "10000");
    expect(screen.getByRole("alert").textContent).toBe("Digite o número da comanda, de 1 a 9999.");
    await enter(input, "   ");
    expect(open).not.toHaveBeenCalled();
  });

  it("sem resposta do servidor: pede para tentar de novo", async () => {
    for (const open of [
      vi.fn<OpenCardFn>(async () => null),
      vi.fn<OpenCardFn>().mockRejectedValue(new Error("x")),
    ]) {
      const { input } = field(open);
      await enter(input, "45");
      expect(screen.getByRole("alert").textContent).toBe("Sem resposta do servidor. Tente de novo.");
      cleanup();
    }
  });

  it("enquanto pergunta ao servidor, o próximo Enter espera, com o texto no campo", async () => {
    let answer: (v: Awaited<ReturnType<OpenCardFn>>) => void = () => undefined;
    const open = vi.fn<OpenCardFn>(() => new Promise((resolve) => (answer = resolve)));
    const { input } = field(open);
    fireEvent.change(input, { target: { value: "45" } });
    fireEvent.submit(input.closest("form")!);
    expect((screen.getByRole("button", { name: "Abrir" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(input, { target: { value: "46" } });
    fireEvent.submit(input.closest("form")!);
    expect(open).toHaveBeenCalledTimes(1);
    expect(input.value).toBe("46");
    await act(async () =>
      answer({ ok: false, error: { code: "CARD_FREE", message: "Comanda 045 sem consumo." }, at: 1 }),
    );
    expect((screen.getByRole("button", { name: "Abrir" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("Câmera: liga a traseira, lê o cartão e abre a conta; QR code que não é de comanda avisa; tocar de novo desliga", async () => {
    const open = going();
    const { input } = field(open);
    const camera = screen.getByRole("button", { name: "Câmera" });
    expect(camera.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(camera);
    expect(camera.getAttribute("aria-pressed")).toBe("true");
    expect(
      screen.getByText("Câmera environment: Câmera para ler a comanda. Digite o número da comanda."),
    ).toBeTruthy();
    scan.text = "https://app.exemplo.com.br/m/abc";
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Ler" })));
    expect(screen.getByRole("alert").textContent).toBe("Este QR code não é de uma comanda.");
    expect(screen.queryByRole("button", { name: "Ler" })).toBeNull();
    expect(document.activeElement).toBe(input);
    expect(open).not.toHaveBeenCalled();

    fireEvent.click(camera);
    scan.text = `https://app.exemplo.com.br/c/${code}`;
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Ler" })));
    expect(open).toHaveBeenCalledWith({ code });
    expect(screen.queryByRole("alert")).toBeNull();

    fireEvent.click(camera);
    fireEvent.click(camera);
    expect(screen.queryByRole("button", { name: "Ler" })).toBeNull();
  });
});

describe("busca pelo número no Caixa (spec 021, US4-4)", () => {
  it("o número digitado filtra a lista; o endereço que o leitor digita não; depois do Enter a lista volta inteira", async () => {
    const { input, onSearch } = field(going());
    fireEvent.change(input, { target: { value: "4" } });
    fireEvent.change(input, { target: { value: "045" } });
    fireEvent.change(input, { target: { value: "https://app" } });
    fireEvent.change(input, { target: { value: "45" } });
    await act(async () => fireEvent.submit(input.closest("form")!));
    expect(onSearch.mock.calls).toEqual([[4], [45], [null], [45], [null]]);
  });

  it("sem quem ouça a busca, o campo funciona igual", async () => {
    const open = going();
    render(<CardScanField open={open} />);
    await enter(screen.getByLabelText("Ler comanda") as HTMLInputElement, "45");
    expect(open).toHaveBeenCalledWith({ number: 45 });
  });
});

describe("leitor USB com o foco fora do campo Ler comanda (spec 021, US4-1)", () => {
  const clock = { t: 0 };
  /** O leitor: teclas com 8 ms entre elas e o Enter, no elemento com o foco. */
  async function scanner(target: Element, text: string) {
    clock.t += 500;
    for (const ch of text) {
      clock.t += 8;
      if (fireEvent.keyDown(target, { key: ch }) && target instanceof HTMLInputElement)
        fireEvent.change(target, { target: { value: target.value + ch } });
    }
    clock.t += 8;
    await act(async () => {
      fireEvent.keyDown(target, { key: "Enter" });
    });
  }

  it("depois de um clique fora, a leitura abre a conta e o foco volta ao campo", async () => {
    const open = going();
    render(<CardScanField open={open} now={() => clock.t} />);
    const input = screen.getByLabelText("Ler comanda") as HTMLInputElement;
    input.blur();
    await scanner(document.body, `https://app.exemplo.com.br/c/${code}`);
    expect(open).toHaveBeenCalledWith({ code });
    expect(document.activeElement).toBe(input);
  });

  it("com o foco no próprio campo, a leitura abre a conta uma vez só", async () => {
    const open = going();
    render(<CardScanField open={open} now={() => clock.t} />);
    const input = screen.getByLabelText("Ler comanda") as HTMLInputElement;
    await scanner(input, `https://app.exemplo.com.br/c/${code}`);
    await act(async () => fireEvent.submit(input.closest("form")!));
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("enquanto pergunta ao servidor, outra leitura fora do campo espera", async () => {
    const open = vi.fn<OpenCardFn>(() => new Promise(() => undefined));
    render(<CardScanField open={open} now={() => clock.t} />);
    const input = screen.getByLabelText("Ler comanda") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "45" } });
    await act(async () => fireEvent.submit(input.closest("form")!));
    input.blur();
    await scanner(document.body, `https://app.exemplo.com.br/c/${code}`);
    expect(open).toHaveBeenCalledTimes(1);
  });
});

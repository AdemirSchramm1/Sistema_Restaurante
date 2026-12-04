// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { CardScanListener } from "./card-scanner";
import type { OpenCardFn } from "./card-scan-field";

/**
 * Leitor USB no Caixa e na conta da comanda (spec 021, US4-1): o leitor digita onde estiver o foco.
 * A leitura vale sem o caixa clicar antes no campo, e o endereço nunca fica escrito em outro campo.
 */
afterEach(cleanup);

const code = "Ab3_-".repeat(8) + "xyz";
const url = `https://app.exemplo.com.br/c/${code}`;
const going = () => vi.fn<OpenCardFn>(async () => ({ ok: true, data: null, at: 1 }));

/** Relógio da tela: o leitor digita com poucos ms entre as teclas, a pessoa bem mais devagar. */
const clock = { t: 0 };
const now = () => clock.t;

/**
 * Teclas como o navegador manda: `keydown` no elemento com o foco e, se ninguém impediu e o foco
 * está num campo, o caractere entra nele. Letra maiúscula vem com Shift. Devolve se o Enter seguiu.
 */
async function keys(target: Element, text: string, gap: number) {
  for (const ch of text) {
    clock.t += gap;
    if (ch !== ch.toLowerCase()) fireEvent.keyDown(target, { key: "Shift", shiftKey: true });
    const typed = fireEvent.keyDown(target, { key: ch, shiftKey: ch !== ch.toLowerCase() });
    if (typed && target instanceof HTMLInputElement)
      fireEvent.change(target, { target: { value: target.value + ch } });
  }
  clock.t += gap;
  let went = true;
  await act(async () => {
    went = fireEvent.keyDown(target, { key: "Enter" });
  });
  return went;
}

/** Um formulário de pagamento com o campo Valor, como na conta da comanda. */
function PaymentForm({ onSubmit }: { onSubmit: () => void }) {
  const [value, setValue] = useState("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <label>
        Valor
        <input value={value} onChange={(e) => setValue(e.target.value)} />
      </label>
    </form>
  );
}

function screenWith(open: OpenCardFn) {
  const submit = vi.fn();
  render(
    <>
      <CardScanListener open={open} now={now} />
      <PaymentForm onSubmit={submit} />
    </>,
  );
  return { submit, amount: screen.getByLabelText("Valor") as HTMLInputElement };
}

describe("leitor USB fora do campo Ler comanda (spec 021, US4-1)", () => {
  it("com o foco em lugar nenhum (o caixa clicou no título), a leitura abre a conta da comanda", async () => {
    const open = going();
    screenWith(open);
    expect(await keys(document.body, url, 8)).toBe(false);
    expect(open).toHaveBeenCalledWith({ code });
  });

  it("com o foco no Valor do pagamento: abre a conta, o Valor volta ao que era e o pagamento não é enviado", async () => {
    const open = going();
    const { amount, submit } = screenWith(open);
    amount.focus();
    await keys(amount, "12,50", 150);
    clock.t += 500;
    expect(await keys(amount, url, 8)).toBe(false);
    expect(open).toHaveBeenCalledWith({ code });
    expect(amount.value).toBe("12,50");
    expect(submit).not.toHaveBeenCalled();
  });

  it("uma pessoa digitando no Valor e apertando Enter continua pagando, sem leitura", async () => {
    const open = going();
    const { amount, submit } = screenWith(open);
    amount.focus();
    clock.t += 500;
    // O Enter segue para o formulário (o navegador envia; o jsdom não, então o teste envia).
    expect(await keys(amount, "74,80", 150)).toBe(true);
    fireEvent.submit(amount.closest("form")!);
    expect(open).not.toHaveBeenCalled();
    expect(amount.value).toBe("74,80");
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("comanda livre, inválida ou sem resposta: o aviso aparece na tela", async () => {
    for (const [open, text] of [
      [
        vi.fn<OpenCardFn>(async () => ({
          ok: false,
          error: { code: "CARD_FREE", message: "Comanda 045 sem consumo." },
          at: 1,
        })),
        "Comanda 045 sem consumo.",
      ],
      [vi.fn<OpenCardFn>().mockRejectedValue(new Error("x")), "Sem resposta do servidor. Tente de novo."],
    ] as const) {
      screenWith(open);
      clock.t += 500;
      await keys(document.body, url, 8);
      expect(screen.getByRole("alert").textContent).toBe(text);
      cleanup();
    }
  });

  it("atalho com Ctrl, Alt ou ⌘ interrompe a rajada; ao sair da tela, o leitor para de ser ouvido", async () => {
    const open = going();
    const { unmount } = render(<CardScanListener open={open} now={now} />);
    clock.t += 500;
    for (const ch of url.slice(0, 30)) {
      clock.t += 8;
      fireEvent.keyDown(document.body, { key: ch });
    }
    fireEvent.keyDown(document.body, { key: "v", ctrlKey: true });
    await keys(document.body, url.slice(30), 8);
    expect(open).not.toHaveBeenCalled();
    unmount();
    clock.t += 500;
    expect(await keys(document.body, url, 8)).toBe(true);
    expect(open).not.toHaveBeenCalled();
  });

  it("num campo de texto longo (observação) o texto também volta; o relógio padrão é o do navegador", async () => {
    const open = going();
    render(
      <>
        <CardScanListener open={open} />
        <textarea aria-label="Observação" defaultValue="sem gelo" />
      </>,
    );
    const note = screen.getByLabelText("Observação") as HTMLTextAreaElement;
    note.focus();
    // Sem `now`, vale o relógio do navegador: as teclas daqui saem juntas, como as do leitor.
    for (const ch of url)
      if (fireEvent.keyDown(note, { key: ch }))
        fireEvent.change(note, { target: { value: note.value + ch } });
    await act(async () => {
      fireEvent.keyDown(note, { key: "Enter" });
    });
    expect(open).toHaveBeenCalledWith({ code });
    expect(note.value).toBe("sem gelo");
  });

  it("leitura sem nada escrito no campo do foco (o leitor só mandou o Enter ali) não mexe no campo", async () => {
    const open = going();
    const { amount } = screenWith(open);
    clock.t += 500;
    for (const ch of url) {
      clock.t += 8;
      fireEvent.keyDown(amount, { key: ch });
    }
    clock.t += 8;
    await act(async () => {
      fireEvent.keyDown(amount, { key: "Enter" });
    });
    expect(open).toHaveBeenCalledWith({ code });
    expect(amount.value).toBe("");
  });
});

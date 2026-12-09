// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ActionState } from "@/actions/_session";
import { CashierLimitForm, CourtesyControl, DiscountPanel, discountPreview } from "./discount-forms";

afterEach(cleanup);

function spy(result: ActionState = { ok: true, data: null, at: 1 }) {
  const calls: Record<string, string>[] = [];
  const action = async (_prev: ActionState, form: FormData): Promise<ActionState> => {
    calls.push(Object.fromEntries([...form.entries()].map(([k, v]) => [k, String(v)])));
    return result;
  };
  return { calls, action };
}

const click = async (name: string) => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
};
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("cortesia de um item (spec 024, US1)", () => {
  const line = { tabId: "t12", version: 4, orderId: "o1", line: 0, productName: "X-Burger", lineQuantity: 2 };

  it("pede quantidade (já vem a da linha) e motivo; envia a linha do pedido", async () => {
    const s = spy();
    const give = spy();
    render(<CourtesyControl {...line} give={give.action} remove={s.action} />);
    await click("Cortesia: X-Burger");
    expect((screen.getByLabelText("Quantidade") as HTMLInputElement).value).toBe("2");
    type("Quantidade", "1");
    type("Motivo da cortesia", "Aniversário");
    await click("Dar cortesia");
    expect(give.calls).toEqual([
      { tabId: "t12", version: "4", orderId: "o1", line: "0", quantity: "1", reason: "Aniversário" },
    ]);
  });

  it("linha de 1 unidade não pergunta a quantidade; Voltar fecha", async () => {
    const give = spy();
    render(<CourtesyControl {...line} lineQuantity={1} give={give.action} remove={spy().action} />);
    await click("Cortesia: X-Burger");
    expect(screen.queryByLabelText("Quantidade")).toBeNull();
    await click("Voltar");
    expect(screen.queryByLabelText("Motivo da cortesia")).toBeNull();
    expect(give.calls).toEqual([]);
  });

  it("com cortesia: mostra quantas, o valor e o motivo; tirar pede confirmação", async () => {
    const remove = spy();
    render(
      <CourtesyControl
        {...line}
        courtesy={{ id: "c1", quantity: 1, amount: "34.00", reason: "Aniversário" }}
        give={spy().action}
        remove={remove.action}
      />,
    );
    expect(screen.getByText("Cortesia · 1 de 2 · −R$ 34,00 · Aniversário")).toBeTruthy();
    await click("Tirar cortesia: X-Burger");
    expect(screen.getByText("Tirar a cortesia de R$ 34,00?")).toBeTruthy();
    await click("Sim, tirar a cortesia");
    expect(remove.calls).toEqual([{ tabId: "t12", version: "4", courtesyId: "c1" }]);
  });

  it("voltar da confirmação não tira", async () => {
    const remove = spy();
    render(
      <CourtesyControl
        {...line}
        courtesy={{ id: "c1", quantity: 2, amount: "68.00", reason: "Casa" }}
        give={spy().action}
        remove={remove.action}
      />,
    );
    await click("Tirar cortesia: X-Burger");
    await click("Voltar");
    expect(screen.queryByText("Tirar a cortesia de R$ 68,00?")).toBeNull();
    expect(remove.calls).toEqual([]);
  });

  it("só leitura (sem ações): mostra a cortesia, sem botões", () => {
    render(
      <CourtesyControl {...line} courtesy={{ id: "c1", quantity: 1, amount: "34.00", reason: "Casa" }} />,
    );
    expect(screen.getByText("Cortesia · 1 de 2 · −R$ 34,00 · Casa")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("só leitura sem cortesia: nada", () => {
    const { container } = render(<CourtesyControl {...line} />);
    expect(container.textContent).toBe("");
  });
});

describe("desconto da conta (spec 024, US2)", () => {
  const tab = {
    id: "t12",
    version: 4,
    subtotal: "77.00",
    courtesy: "0.00",
    paid: "0.00",
    serviceRate: "10",
    serviceWaived: false,
  };

  it("prévia do novo total: desconto antes da taxa", () => {
    expect(discountPreview(tab, "PERCENT", "10")).toBe("76.23");
    expect(discountPreview(tab, "AMOUNT", "5")).toBe("79.20");
    expect(discountPreview(tab, "AMOUNT", "5,50")).toBe("78.65");
    expect(discountPreview({ ...tab, courtesy: "9.00" }, "PERCENT", "50")).toBe("37.40");
    expect(discountPreview({ ...tab, serviceWaived: true }, "AMOUNT", "7")).toBe("70.00");
    expect(discountPreview({ ...tab, serviceRate: null }, "AMOUNT", "7")).toBe("70.00");
    expect(discountPreview(tab, "AMOUNT", "")).toBe(null);
    expect(discountPreview(tab, "AMOUNT", "abc")).toBe(null);
    expect(discountPreview(tab, "AMOUNT", "0")).toBe(null);
    expect(discountPreview(tab, "AMOUNT", "78")).toBe(null);
    expect(discountPreview(tab, "PERCENT", "101")).toBe(null);
    const { courtesy: _none, ...noCourtesy } = tab;
    expect(discountPreview(noCourtesy, "AMOUNT", "7")).toBe("77.00");
  });

  it("dar desconto em %: tipo, valor, motivo e a prévia", async () => {
    const set = spy();
    render(<DiscountPanel tab={tab} set={set.action} remove={spy().action} />);
    await click("Dar desconto");
    fireEvent.click(screen.getByLabelText("Em %"));
    type("Desconto", "10");
    expect(screen.getByText("Novo total: R$ 76,23")).toBeTruthy();
    type("Motivo do desconto", "Cliente da casa");
    await click("Confirmar desconto");
    expect(set.calls).toEqual([
      { tabId: "t12", version: "4", kind: "PERCENT", value: "10", reason: "Cliente da casa" },
    ]);
  });

  it("em R$ é o padrão; Voltar fecha", async () => {
    const set = spy();
    render(<DiscountPanel tab={tab} set={set.action} remove={spy().action} />);
    await click("Dar desconto");
    expect((screen.getByLabelText("Em R$") as HTMLInputElement).checked).toBe(true);
    type("Desconto", "5");
    expect(screen.getByText("Novo total: R$ 79,20")).toBeTruthy();
    await click("Voltar");
    expect(screen.queryByLabelText("Desconto")).toBeNull();
    expect(set.calls).toEqual([]);
  });

  it("com desconto: mostra o tipo, o valor e o motivo; trocar e tirar", async () => {
    const remove = spy();
    const set = spy();
    const withRule = {
      ...tab,
      discount: "7.70",
      discountRule: { kind: "PERCENT" as const, value: "10.00", reason: "Cliente da casa" },
    };
    render(<DiscountPanel tab={withRule} set={set.action} remove={remove.action} />);
    expect(screen.getByText("Desconto de 10% (R$ 7,70) · Cliente da casa")).toBeTruthy();
    await click("Tirar desconto");
    expect(screen.getByText("Tirar o desconto de R$ 7,70 desta conta?")).toBeTruthy();
    await click("Sim, tirar o desconto");
    expect(remove.calls).toEqual([{ tabId: "t12", version: "4" }]);
    cleanup();
    render(<DiscountPanel tab={withRule} set={set.action} remove={remove.action} />);
    await click("Trocar desconto");
    expect((screen.getByLabelText("Em %") as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText("Desconto") as HTMLInputElement).value).toBe("10");
    expect((screen.getByLabelText("Motivo do desconto") as HTMLTextAreaElement).value).toBe(
      "Cliente da casa",
    );
  });

  it("desconto em R$ aparece em reais; voltar da confirmação não tira", async () => {
    const remove = spy();
    render(
      <DiscountPanel
        tab={{
          ...tab,
          discount: "5.00",
          discountRule: { kind: "AMOUNT", value: "5.00", reason: "Combinado" },
        }}
        set={spy().action}
        remove={remove.action}
      />,
    );
    expect(screen.getByText("Desconto de R$ 5,00 · Combinado")).toBeTruthy();
    await click("Tirar desconto");
    await click("Voltar");
    expect(remove.calls).toEqual([]);
    await click("Trocar desconto");
    expect((screen.getByLabelText("Desconto") as HTMLInputElement).value).toBe("5,00");
  });

  it("recusa do servidor aparece", async () => {
    const set = spy({
      ok: false,
      error: {
        code: "DISCOUNT_LIMIT",
        message: "O caixa pode dar até 10% desta conta (R$ 7,70). Chame o gerente.",
      },
      at: 1,
    });
    render(<DiscountPanel tab={tab} set={set.action} remove={spy().action} />);
    await click("Dar desconto");
    type("Desconto", "20");
    type("Motivo do desconto", "x");
    await click("Confirmar desconto");
    expect(
      await screen.findByText("O caixa pode dar até 10% desta conta (R$ 7,70). Chame o gerente."),
    ).toBeTruthy();
  });
});

describe("limite do caixa (spec 024, US3)", () => {
  it("mostra o limite atual e envia o novo", async () => {
    const s = spy();
    render(<CashierLimitForm limit="10.00" version={3} action={s.action} />);
    const input = screen.getByLabelText("Desconto máximo do caixa (%)") as HTMLInputElement;
    expect(input.value).toBe("10");
    expect(
      screen.getByText(
        "Cortesias e desconto somados, em % da conta. 0 = o caixa não dá desconto nem cortesia.",
      ),
    ).toBeTruthy();
    fireEvent.change(input, { target: { value: "12,5" } });
    await click("Salvar limite");
    expect(s.calls).toEqual([{ version: "3", limit: "12,5" }]);
  });
});

describe("formulário fecha quando a conta muda (spec 024)", () => {
  it("cortesia e desconto: aberto na versão 4, fechado na 5", async () => {
    const line = { tabId: "t12", orderId: "o1", line: 0, productName: "Suco", lineQuantity: 1 };
    const { rerender } = render(<CourtesyControl {...line} version={4} give={spy().action} />);
    await click("Cortesia: Suco");
    expect(screen.getByLabelText("Motivo da cortesia")).toBeTruthy();
    rerender(<CourtesyControl {...line} version={5} give={spy().action} />);
    expect(screen.queryByLabelText("Motivo da cortesia")).toBeNull();
    cleanup();
    const tab = { id: "t12", subtotal: "77.00", paid: "0.00", serviceRate: null, serviceWaived: false };
    const panel = render(
      <DiscountPanel tab={{ ...tab, version: 4 }} set={spy().action} remove={spy().action} />,
    );
    await click("Dar desconto");
    expect(screen.getByLabelText("Motivo do desconto")).toBeTruthy();
    panel.rerender(<DiscountPanel tab={{ ...tab, version: 5 }} set={spy().action} remove={spy().action} />);
    expect(screen.queryByLabelText("Motivo do desconto")).toBeNull();
  });
});

describe("desconto que arredonda para zero (spec 024)", () => {
  it("regra sem valor em reais ainda aparece, com R$ 0,00", () => {
    const tab = {
      id: "t1",
      version: 1,
      subtotal: "0.50",
      paid: "0.00",
      serviceRate: null,
      serviceWaived: false,
    };
    render(
      <DiscountPanel
        tab={{ ...tab, discountRule: { kind: "PERCENT", value: "0.5", reason: "Teste" } }}
        set={spy().action}
        remove={spy().action}
      />,
    );
    expect(screen.getByText("Desconto de 0,5% (R$ 0,00) · Teste")).toBeTruthy();
  });
});

// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { act, cleanup, render, screen, fireEvent } from "@testing-library/react";
import { MovementForm, type MovementItemOption } from "./movement-form";

afterEach(cleanup);

const ITEMS: MovementItemOption[] = [
  { id: "tomate", label: "Tomate", unit: "kg", packageLabel: "Caixa", packageFactor: "20", balance: "10" },
  { id: "ovo", label: "Ovo", unit: "un", packageLabel: null, packageFactor: null, balance: "30" },
];
const noop = async () => null;
const renderForm = (over: Partial<Parameters<typeof MovementForm>[0]> = {}) =>
  render(
    <MovementForm
      action={noop}
      items={ITEMS}
      types={["PURCHASE", "LOSS", "ADJUSTMENT"]}
      today="2026-11-02"
      {...over}
    />,
  );

const values = (el: HTMLElement) =>
  [...(el as HTMLSelectElement).options].map((o) => o.value).filter(Boolean);

describe("formulário de lançamento (spec 004)", () => {
  it("compra pede item, quantidade, valor pago e data; sem motivo", () => {
    renderForm();
    for (const l of ["Item", "Quantidade", "Valor total pago (R$)", "Data"])
      expect(screen.getByLabelText(l), l).toBeTruthy();
    expect(screen.queryByLabelText("Motivo")).toBeNull();
  });

  it("item com embalagem permite lançar em caixas e mostra quanto vai entrar", () => {
    renderForm();
    fireEvent.change(screen.getByLabelText("Item"), { target: { value: "tomate" } });
    expect(values(screen.getByLabelText("Medida"))).toEqual(["g", "kg", "PACKAGE"]);
    fireEvent.change(screen.getByLabelText("Medida"), { target: { value: "PACKAGE" } });
    fireEvent.change(screen.getByLabelText("Quantidade"), { target: { value: "3" } });
    expect(screen.getByTestId("movement-preview").textContent).toBe("Vai entrar: 60 kg");
    fireEvent.change(screen.getByLabelText("Valor total pago (R$)"), { target: { value: "240" } });
    expect(screen.getByTestId("movement-unit-cost").textContent).toBe("R$ 4,00 por kg");
  });

  it("perda pede motivo da lista e mostra o saldo", () => {
    renderForm();
    fireEvent.change(screen.getByLabelText("Tipo de lançamento"), { target: { value: "LOSS" } });
    fireEvent.change(screen.getByLabelText("Item"), { target: { value: "tomate" } });
    expect(screen.getByLabelText("Motivo")).toBeTruthy();
    expect(screen.queryByLabelText("Valor total pago (R$)")).toBeNull();
    expect(values(screen.getByLabelText("Medida"))).toEqual(["g", "kg"]);
    expect(screen.getByTestId("movement-balance").textContent).toBe("Em estoque: 10 kg");
    fireEvent.change(screen.getByLabelText("Quantidade"), { target: { value: "500" } });
    fireEvent.change(screen.getByLabelText("Medida"), { target: { value: "g" } });
    expect(screen.getByTestId("movement-preview").textContent).toBe("Vai sair: 0,5 kg");
  });

  it("perda não oferece 'Pedido cancelado': só o cancelamento do pedido usa (spec 011)", () => {
    renderForm();
    fireEvent.change(screen.getByLabelText("Tipo de lançamento"), { target: { value: "LOSS" } });
    const labels = [...(screen.getByLabelText("Motivo") as HTMLSelectElement).options].map(
      (o) => o.textContent,
    );
    expect(labels).toContain("Queimou");
    expect(labels).not.toContain("Pedido cancelado");
  });

  it("acerto pergunta quanto tem de verdade e avisa que precisa de aprovação", () => {
    renderForm();
    fireEvent.change(screen.getByLabelText("Tipo de lançamento"), { target: { value: "ADJUSTMENT" } });
    fireEvent.change(screen.getByLabelText("Item"), { target: { value: "tomate" } });
    fireEvent.change(screen.getByLabelText("Quanto tem de verdade"), { target: { value: "8" } });
    expect(screen.getByTestId("movement-preview").textContent).toBe("Diferença: −2 kg (faltam)");
    expect(screen.getByText(/outro gerente precisa aprovar/i)).toBeTruthy();
  });

  it("só mostra os tipos que a pessoa pode lançar", () => {
    renderForm({ types: ["LOSS", "ADJUSTMENT"] });
    expect(values(screen.getByLabelText("Tipo de lançamento"))).toEqual(["LOSS", "ADJUSTMENT"]);
  });

  it("depois de erro do servidor mantém o digitado e mostra o erro no campo", async () => {
    const failing = async () => ({
      ok: false as const,
      error: { code: "INSUFFICIENT_STOCK" as const, field: "quantity", message: "Só há 10 kg." },
      at: 1,
    });
    renderForm({ action: failing });
    fireEvent.change(screen.getByLabelText("Tipo de lançamento"), { target: { value: "LOSS" } });
    fireEvent.change(screen.getByLabelText("Item"), { target: { value: "tomate" } });
    fireEvent.change(screen.getByLabelText("Quantidade"), { target: { value: "50" } });
    await act(async () => {
      fireEvent.submit(screen.getByRole("form", { name: "Lançamento" }));
    });
    expect((await screen.findAllByText("Só há 10 kg.")).length).toBeGreaterThan(0);
    expect((screen.getByLabelText("Quantidade") as HTMLInputElement).value).toBe("50");
    expect(screen.getByLabelText("Quantidade").getAttribute("aria-invalid")).toBe("true");
  });

  it("enquanto o próximo lançamento salva, o aviso do anterior some e volta só quando ele termina", async () => {
    let finish: () => void = () => {};
    let calls = 0;
    const action = () => {
      calls += 1;
      if (calls === 1) return Promise.resolve({ ok: true as const, data: null, at: 1 });
      return new Promise<{ ok: true; data: null; at: number }>((resolve) => {
        finish = () => resolve({ ok: true, data: null, at: 2 });
      });
    };
    renderForm({ action });
    const submit = () => fireEvent.submit(screen.getByRole("form", { name: "Lançamento" }));
    await act(async () => submit());
    expect(screen.getByText("Lançamento registrado.")).toBeTruthy();

    await act(async () => submit());
    expect(screen.queryByText("Lançamento registrado.")).toBeNull();
    expect(screen.getByRole("button", { name: "Salvando…" })).toBeTruthy();

    await act(async () => finish());
    expect(screen.getByText("Lançamento registrado.")).toBeTruthy();
  });

  it("depois de lançar, item, quantidade, valor e observação ficam limpos; tipo, fornecedor e data ficam (ensaio de um dia inteiro)", async () => {
    const action = async () => ({ ok: true as const, data: null, at: 1 });
    renderForm({ action, suppliers: [{ id: "s1", name: "Hortifruti do João", packages: [] }] });
    const field = (l: string) => screen.getByLabelText(l) as HTMLInputElement;
    fireEvent.change(field("Fornecedor (opcional)"), { target: { value: "s1" } });
    fireEvent.change(field("Item"), { target: { value: "tomate" } });
    fireEvent.change(field("Quantidade"), { target: { value: "3" } });
    fireEvent.change(field("Valor total pago (R$)"), { target: { value: "120,00" } });
    fireEvent.change(field("Data"), { target: { value: "2026-11-01" } });
    fireEvent.change(field("Observação (opcional)"), { target: { value: "nota 123" } });
    await act(async () => fireEvent.submit(screen.getByRole("form", { name: "Lançamento" })));

    expect(screen.getByText("Lançamento registrado.")).toBeTruthy();
    expect(field("Item").value).toBe("");
    expect(field("Quantidade").value).toBe("");
    expect(field("Valor total pago (R$)").value).toBe("");
    expect(field("Observação (opcional)").value).toBe("");
    expect(screen.queryByText(/Vai entrar/)).toBeNull();
    expect(field("Tipo de lançamento").value).toBe("PURCHASE");
    expect(field("Fornecedor (opcional)").value).toBe("s1");
    expect(field("Data").value).toBe("2026-11-01");
  });

  it("recusa depois de um lançamento salvo não apaga o que a pessoa digitou", async () => {
    let calls = 0;
    const action = async () => {
      calls += 1;
      return calls === 1
        ? { ok: true as const, data: null, at: 1 }
        : {
            ok: false as const,
            error: { code: "VALIDATION" as const, field: "quantity", message: "Quantidade inválida." },
            at: 2,
          };
    };
    renderForm({ action });
    const field = (l: string) => screen.getByLabelText(l) as HTMLInputElement;
    const submit = () => fireEvent.submit(screen.getByRole("form", { name: "Lançamento" }));
    await act(async () => submit());
    fireEvent.change(field("Item"), { target: { value: "ovo" } });
    fireEvent.change(field("Quantidade"), { target: { value: "12" } });
    await act(async () => submit());
    expect(field("Item").value).toBe("ovo");
    expect(field("Quantidade").value).toBe("12");
  });
});

describe("fornecedor na compra (spec 007, US4)", () => {
  const SUPPLIERS = [
    {
      id: "s1",
      name: "Hortifruti do João",
      packages: [{ itemId: "tomate", packageLabel: "Caixa", packageQuantity: "18" }],
    },
    { id: "s2", name: "Mercado", packages: [] },
  ];

  it("compra tem o campo Fornecedor (opcional); perda não", () => {
    renderForm({ suppliers: SUPPLIERS });
    const select = screen.getByLabelText("Fornecedor (opcional)") as HTMLSelectElement;
    expect([...select.options].map((o) => o.textContent)).toEqual([
      "Sem fornecedor",
      "Hortifruti do João",
      "Mercado",
    ]);
    fireEvent.change(screen.getByLabelText("Tipo de lançamento"), { target: { value: "LOSS" } });
    expect(screen.queryByLabelText("Fornecedor (opcional)")).toBeNull();
  });

  it("fornecedor com caixa própria acrescenta a medida e calcula quanto entra", () => {
    renderForm({ suppliers: SUPPLIERS });
    fireEvent.change(screen.getByLabelText("Item"), { target: { value: "tomate" } });
    fireEvent.change(screen.getByLabelText("Fornecedor (opcional)"), { target: { value: "s1" } });
    const unit = screen.getByLabelText("Medida") as HTMLSelectElement;
    expect(values(unit)).toEqual(["g", "kg", "PACKAGE", "SUPPLIER_PACKAGE"]);
    expect([...unit.options].at(-1)!.textContent).toBe("Caixa do fornecedor (18 kg)");
    fireEvent.change(unit, { target: { value: "SUPPLIER_PACKAGE" } });
    fireEvent.change(screen.getByLabelText("Quantidade"), { target: { value: "2" } });
    expect(screen.getByTestId("movement-preview").textContent).toBe("Vai entrar: 36 kg");

    fireEvent.change(screen.getByLabelText("Fornecedor (opcional)"), { target: { value: "s2" } });
    expect(values(screen.getByLabelText("Medida"))).toEqual(["g", "kg", "PACKAGE"]);
  });
});

describe("formulário de lançamento: casos que faltavam (spec 018, US2)", () => {
  const submit = async () => {
    await act(async () => {
      fireEvent.submit(screen.getByRole("form", { name: "Lançamento" }));
    });
  };
  const keyOf = () =>
    (
      screen
        .getByRole("form", { name: "Lançamento" })
        .querySelector('input[name="idempotencyKey"]') as HTMLInputElement
    ).value;

  it("acerto: contagem igual ao saldo não tem diferença; maior diz que sobram; enviado avisa da aprovação", async () => {
    renderForm({ action: async () => ({ ok: true, data: null, at: 1 }) });
    fireEvent.change(screen.getByLabelText("Tipo de lançamento"), { target: { value: "ADJUSTMENT" } });
    fireEvent.change(screen.getByLabelText("Item"), { target: { value: "tomate" } });
    fireEvent.change(screen.getByLabelText("Quanto tem de verdade"), { target: { value: "10" } });
    expect(screen.getByTestId("movement-preview").textContent).toBe("Sem diferença: o saldo já é esse.");
    fireEvent.change(screen.getByLabelText("Quanto tem de verdade"), { target: { value: "12500" } });
    fireEvent.change(screen.getByLabelText("Medida"), { target: { value: "g" } });
    expect(screen.getByTestId("movement-preview").textContent).toBe("Diferença: +2,5 kg (sobram)");
    await submit();
    expect(await screen.findByText("Pedido de acerto enviado para aprovação.")).toBeTruthy();
  });

  it("valor pago recusado pelo servidor fica marcado", async () => {
    renderForm({
      action: async () => ({
        ok: false as const,
        error: { code: "INVALID_AMOUNT" as const, field: "totalPaid", message: "Valor inválido." },
        at: 1,
      }),
    });
    await submit();
    expect(screen.getByLabelText("Valor total pago (R$)").getAttribute("aria-invalid")).toBe("true");
  });

  it("sem tipo liberado começa pela perda; navegador sem randomUUID (http na rede local) ainda gera a chave", () => {
    const original = crypto.randomUUID;
    Object.defineProperty(crypto, "randomUUID", { value: undefined, configurable: true });
    try {
      renderForm({ types: [] });
      expect(screen.getByLabelText("Motivo")).toBeTruthy();
      expect(keyOf()).toMatch(/^0\.\d+-0$/);
    } finally {
      Object.defineProperty(crypto, "randomUUID", { value: original, configurable: true });
    }
  });
});

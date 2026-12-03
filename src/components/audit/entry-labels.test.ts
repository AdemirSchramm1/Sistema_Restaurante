import { describe, expect, it } from "vitest";
import { changeLines, entryLabel, operationLabel, recordHref, recordName, whoDid } from "./entry-labels";

const e = (action: "CREATE" | "UPDATE" | "DEACTIVATE" | "REACTIVATE" | "DENIED", changes = {}) => ({
  action,
  changes,
});

describe("rótulos de um registro da trilha (spec 019, FR-004: um tradutor só)", () => {
  it("ação em português", () => {
    expect(
      (["CREATE", "UPDATE", "DEACTIVATE", "REACTIVATE", "DENIED"] as const).map((a) => entryLabel(e(a))),
    ).toEqual(["Criou", "Alterou", "Inativou", "Reativou", "Tentou sem permissão"]);
  });

  it("mudanças do cardápio dizem o que foi feito", () => {
    expect(entryLabel(e("UPDATE", { event: "menu.details" }))).toBe("Alterou no cardápio");
    expect(entryLabel(e("UPDATE", { event: "menu.section.delete" }))).toBe("Apagou a seção");
    expect(entryLabel(e("UPDATE", { event: "menu.photo.set", photo: [null, "a/b"] }))).toBe(
      "Pôs foto no cardápio",
    );
    expect(entryLabel(e("UPDATE", { event: "menu.photo.set", photo: ["a/b", "c/d"] }))).toBe(
      "Trocou a foto do cardápio",
    );
    expect(entryLabel(e("UPDATE", { event: "outro" }))).toBe("Alterou");
    expect(entryLabel(e("UPDATE", { event: 3 }))).toBe("Alterou");
  });

  it("o que mudou: só antes → depois, sem caminho de arquivo, e só na alteração", () => {
    const changes = { name: ["A", "B"], photo: ["a/b", "c/d"], event: "menu.details", roles: ["x"] };
    expect(changeLines(e("UPDATE", changes))).toEqual(["Nome: A → B"]);
    expect(changeLines(e("CREATE", { name: [null, "A"] }))).toEqual([]);
    expect(changeLines({ action: "UPDATE", changes: null })).toEqual([]);
  });

  it("nome do registro quando está nas mudanças", () => {
    expect(recordName({ name: [null, "Tomate"] })).toBe("Tomate");
    expect(recordName({ name: ["Tomate", null] })).toBe("Tomate");
    expect(recordName({ description: ["Tomate", "Tomate italiano"] })).toBe("Tomate italiano");
    expect(recordName({ name: [null, 3] })).toBeNull();
    expect(recordName({ name: "solto" })).toBeNull();
    expect(recordName({ action: "x" })).toBeNull();
    expect(recordName(null)).toBeNull();
  });

  it("quem fez: o nome, ou Sistema, ou o cliente pelo QR code", () => {
    expect(whoDid({ userName: "Ana", origin: { channel: "web" } })).toBe("Ana");
    expect(whoDid({ userName: null, origin: { channel: "web" } })).toBe("Cliente pelo QR code");
    expect(whoDid({ userName: null, origin: { channel: "system" } })).toBe("Sistema");
    expect(whoDid({ userName: null, origin: { channel: "test" } })).toBe("Sistema");
  });

  it("tipo de operação da entidade, ou a entidade como veio", () => {
    expect(operationLabel("adjustment_request")).toBe("Lançamentos de estoque");
    expect(operationLabel("coisa_nova")).toBe("coisa_nova");
  });

  it("link para o registro que tem tela", () => {
    const id = "0193a1b2-0000-7000-8000-000000000001";
    expect(recordHref("item", id)).toBe(`/estoque/itens/${id}`);
    expect(recordHref("recipe", id)).toBe(`/estoque/produtos/${id}`);
    expect(recordHref("supplier", id)).toBe(`/estoque/fornecedores/${id}`);
    expect(recordHref("addon", id)).toBe(`/pedidos/adicionais/${id}`);
    expect(recordHref("order", id)).toBe(`/pedidos/${id}`);
    expect(recordHref("table_tab", id)).toBe(`/caixa/${id}`);
    expect(recordHref("cash_session", id)).toBe(`/caixa/turnos/${id}`);
    expect(recordHref("membership", id)).toBeNull();
    expect(recordHref("item", null)).toBeNull();
  });

  describe("o dia do restaurante na Auditoria (ensaio de um dia inteiro)", () => {
    const on = (entity: string, action: "CREATE" | "UPDATE", changes: Record<string, unknown>) => ({
      entity,
      action,
      changes,
    });

    it("pedido: situação em português, motivo do cancelamento e o número no nome", () => {
      const cancel = { number: 36, status: ["RECEIVED", "CANCELLED"], cancelReason: "OUT_OF_PRODUCT" };
      expect(changeLines(on("order", "UPDATE", cancel))).toEqual([
        "Situação: Recebido → Cancelado",
        "Motivo: Produto acabou",
      ]);
      expect(
        changeLines(
          on("order", "UPDATE", {
            number: 7,
            status: ["PREPARING", "CANCELLED"],
            cancelReason: "OTHER",
            cancelNote: "Cliente foi embora",
          }),
        ),
      ).toEqual(["Situação: Em preparo → Cancelado", "Motivo: Outro", "Observação: Cliente foi embora"]);
      expect(changeLines(on("order", "UPDATE", { number: 7, status: ["READY", "DELIVERED"] }))).toEqual([
        "Situação: Pronto → Entregue",
      ]);
      expect(recordName(cancel)).toBe("Pedido 36");
      expect(
        changeLines(on("order", "CREATE", { source: "STAFF", tableId: "x", number: 36, total: "73.90" })),
      ).toEqual(["Total: R$ 73,90"]);
    });

    it("conta da mesa: pagamento lançado e tirado, fechar e reabrir com o motivo", () => {
      expect(
        changeLines(
          on("table_tab", "UPDATE", {
            paymentAdded: { method: "CASH", amount: "160.16", received: "200.00", change: "39.84" },
          }),
        ),
      ).toEqual(["Pagamento lançado: R$ 160,16, Dinheiro (recebido R$ 200,00, troco R$ 39,84)"]);
      expect(
        changeLines(
          on("table_tab", "UPDATE", { paymentAdded: { method: "PIX", amount: "48.43", change: null } }),
        ),
      ).toEqual(["Pagamento lançado: R$ 48,43, Pix"]);
      expect(
        changeLines(
          on("table_tab", "UPDATE", { paymentRemoved: { method: "DEBIT_CARD", amount: "145.31" } }),
        ),
      ).toEqual(["Pagamento tirado: R$ 145,31, Cartão de débito"]);
      expect(changeLines(on("table_tab", "UPDATE", { status: ["OPEN", "CLOSED"] }))).toEqual([
        "Situação: Aberta → Fechada",
      ]);
      expect(
        changeLines(on("table_tab", "UPDATE", { status: ["CLOSED", "OPEN"], reason: "Cobrou errado" })),
      ).toEqual(["Situação: Fechada → Aberta", "Motivo: Cobrou errado"]);
    });

    it("caixa do dia: abrir, sangria, reforço, contagem e fechamento", () => {
      expect(
        changeLines(
          on("cash_session", "CREATE", {
            opened: { openingFloat: "150.00", previousKept: "150.00", note: null },
          }),
        ),
      ).toEqual(["Troco inicial: R$ 150,00"]);
      expect(
        changeLines(
          on("cash_session", "UPDATE", {
            entryAdded: { kind: "WITHDRAWAL", amount: "100.00", reason: "SAFE", note: null },
          }),
        ),
      ).toEqual(["Sangria: R$ 100,00, Cofre"]);
      expect(
        changeLines(
          on("cash_session", "UPDATE", {
            entryAdded: { kind: "SUPPLY", amount: "50.00", reason: null, note: "Troco do banco" },
          }),
        ),
      ).toEqual(["Reforço: R$ 50,00", "Observação: Troco do banco"]);
      expect(
        changeLines(on("cash_session", "UPDATE", { entryRemoved: { kind: "WITHDRAWAL", amount: "100.00" } })),
      ).toEqual(["Sangria tirada: R$ 100,00"]);
      expect(
        changeLines(on("cash_session", "UPDATE", { entryRemoved: { kind: "SUPPLY", amount: "50.00" } })),
      ).toEqual(["Reforço tirado: R$ 50,00"]);
      expect(
        changeLines(
          on("cash_session", "CREATE", {
            opened: { openingFloat: "80.00", previousKept: "150.00", note: "Levei 70 ao banco" },
          }),
        ),
      ).toEqual(["Troco inicial: R$ 80,00", "Observação: Levei 70 ao banco"]);
      expect(
        changeLines(
          on("cash_session", "UPDATE", {
            closed: {
              expected: "100.00",
              counted: "103.00",
              difference: "3.00",
              kept: "100.00",
              note: "Gorjeta",
            },
          }),
        ),
      ).toEqual([
        "Fechou: esperado R$ 100,00, contado R$ 103,00, Sobra R$ 3,00",
        "Fica na gaveta: R$ 100,00",
        "Observação: Gorjeta",
      ]);
      expect(changeLines(on("cash_session", "UPDATE", { counted: { counted: "258.00" } }))).toEqual([
        "Contagem: R$ 258,00",
      ]);
      expect(
        changeLines(
          on("cash_session", "UPDATE", {
            closed: {
              expected: "260.16",
              counted: "258.00",
              difference: "-2.16",
              kept: "150.00",
              serviceCharge: "34.15",
              note: "Troco dado a mais",
            },
          }),
        ),
      ).toEqual([
        "Fechou: esperado R$ 260,16, contado R$ 258,00, Falta R$ 2,16",
        "Fica na gaveta: R$ 150,00",
        "Observação: Troco dado a mais",
      ]);
      expect(
        changeLines(
          on("cash_session", "UPDATE", {
            closed: { expected: "198.43", counted: "198.43", difference: "0.00", kept: "198.43", note: null },
          }),
        ),
      ).toEqual(["Fechou: esperado R$ 198,43, contado R$ 198,43, Bateu", "Fica na gaveta: R$ 198,43"]);
    });

    it("acerto de estoque, lançamento, tablet e convite sem código em inglês", () => {
      expect(changeLines(on("adjustment_request", "UPDATE", { status: ["PENDING", "APPROVED"] }))).toEqual([
        "Situação: Esperando aprovação → Aprovado",
      ]);
      expect(
        changeLines(on("stock_movement", "CREATE", { type: "LOSS", itemId: "x", quantity: "-0.25" })),
      ).toEqual(["Perda: -0,25"]);
      expect(changeLines(on("stock_movement", "CREATE", {}))).toEqual([]);
      expect(changeLines(on("dining_table", "UPDATE", { tablet: "bound" }))).toEqual(["Tablet: ligado"]);
      expect(changeLines(on("dining_table", "UPDATE", { tablet: "link_created" }))).toEqual([
        "Tablet: link criado",
      ]);
      expect(changeLines(on("invitation", "UPDATE", { status: ["PENDING", "REVOKED"] }))).toEqual([
        "Situação: Esperando resposta → Cancelado",
      ]);
      expect(changeLines(on("dining_table", "UPDATE", { tablet: "novo" }))).toEqual(["Tablet: novo"]);
      expect(changeLines(on("order", "UPDATE", { status: ["RECEIVED", "NOVA"] }))).toEqual([
        "Situação: Recebido → NOVA",
      ]);
      expect(changeLines({ action: "UPDATE", changes: { status: ["A", "B"] } })).toEqual(["Situação: A → B"]);
    });
  });
});

describe("comandas na Auditoria (spec 021, US2-8)", () => {
  it("o registro diz qual comanda ou quais comandas, nunca o código do QR code", () => {
    expect(recordName({ cards: "1 a 50, 60" })).toBe("Comandas 1 a 50, 60");
    expect(recordName({ card: 45, qrRotatedAt: [null, "2026-12-03T10:00:00.000Z"] })).toBe("Comanda 045");
    expect(recordName({ card: 45, active: [true, false] })).toBe("Comanda 045");
    expect(operationLabel("tab_card")).toBe("Mesas e QR code");
  });

  it("a troca do modo de conta diz de qual para qual", () => {
    expect(
      changeLines({ entity: "restaurant", action: "UPDATE", changes: { tabMode: ["TABLE", "CARD"] } }),
    ).toEqual(["Modo de conta: Conta por mesa → Comanda"]);
  });
});

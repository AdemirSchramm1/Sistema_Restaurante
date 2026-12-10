import { describe, expect, it } from "vitest";
import { audit, brl, cents, percentile } from "../../scripts/perf/carga-conferencia.mjs";

/**
 * Conferência do teste de carga (docs/sistema/04-desempenho.md, "Carga real"): no fim, nenhum pedido
 * perdido ou repetido, nenhuma comanda com duas contas e o total do turno igual à soma das contas
 * fechadas. Cada caso quebra uma dessas regras e espera o problema no relatório.
 */

const turnId = "turno-1";
type Input = Parameters<typeof audit>[0];

function comandaRun(): Input {
  return {
    mode: "comanda",
    confirmed: [
      { who: "cel0", channel: "celular", number: 1, total: "28.00", card: 1, table: null },
      { who: "tab0", channel: "tablet", number: 2, total: "18.00", card: 1, table: "3" },
      { who: "garcom", channel: "garçom", number: 3, total: "9.00", card: 2, table: "3" },
    ],
    orders: [
      { number: 1, total: "28.00", status: "DELIVERED", tabId: "a", card: 1, table: null },
      { number: 2, total: "18.00", status: "DELIVERED", tabId: "a", card: 1, table: "3" },
      { number: 3, total: "9.00", status: "DELIVERED", tabId: "b", card: 2, table: "3" },
    ],
    tabs: [
      {
        id: "a",
        status: "CLOSED",
        card: 1,
        table: null,
        subtotal: "46.00",
        total: "50.60",
        cashSessionId: turnId,
      },
      {
        id: "b",
        status: "CLOSED",
        card: 2,
        table: "3",
        subtotal: "9.00",
        total: "9.90",
        cashSessionId: turnId,
      },
    ],
    seenInKitchen: new Set([1, 2, 3]),
    duplicateOpenTabsSeen: [],
    turn: { id: turnId, received: "R$ 60,50" },
  };
}

describe("conferência da carga", () => {
  it("rodada certa: nenhum problema e o total do turno igual à soma das contas", () => {
    const r = audit(comandaRun());
    expect(r.problemas).toEqual([]);
    expect(r.somaDasContasFechadas).toBe("60.50");
    expect(r.totalDoTurno).toBe("60.50");
    expect(r.contas).toBe(2);
  });

  it("pedido confirmado que não está no banco é perdido", () => {
    const run = comandaRun();
    run.orders = run.orders.filter((o) => o.number !== 2);
    run.tabs[0]!.subtotal = "28.00";
    run.tabs[0]!.total = "30.80";
    run.turn = { id: turnId, received: "40,70" };
    const r = audit(run);
    expect(r.perdidos).toEqual([2]);
    expect(r.problemas).toEqual(["pedidos confirmados que não estão no banco: 2"]);
  });

  it("número repetido no banco, confirmação repetida e pedido sem confirmação", () => {
    const run = comandaRun();
    run.orders.push({ ...run.orders[2]! });
    run.confirmed.push({ ...run.confirmed[0]! });
    run.orders.push({ number: 4, total: "5.00", status: "CANCELLED", tabId: "b", card: 2, table: "3" });
    const r = audit(run);
    expect(r.problemas).toEqual([
      "números repetidos no banco: 3",
      "o mesmo pedido confirmado duas vezes: 1",
      "pedidos no banco sem confirmação no aparelho: 4",
      // O pedido repetido também entra na conta: a soma dos pedidos passa do subtotal.
      "conta com subtotal diferente da soma dos pedidos: b",
    ]);
  });

  it("total diferente, outra comanda e pedido que não chegou à cozinha", () => {
    const run = comandaRun();
    run.confirmed[0]!.total = "28.01";
    run.confirmed[2]!.card = 3;
    run.seenInKitchen.delete(2);
    expect(audit(run).problemas).toEqual([
      "total diferente do confirmado: 1",
      "pedido em outra comanda ou mesa: 3",
      "pedidos que não apareceram na cozinha: 2",
    ]);
  });

  it("comanda com duas contas: pedidos da mesma comanda em contas diferentes", () => {
    const run = comandaRun();
    run.orders[1]!.tabId = "c";
    run.tabs.push({
      id: "c",
      status: "CLOSED",
      card: 1,
      table: "3",
      subtotal: "18.00",
      total: "19.80",
      cashSessionId: turnId,
    });
    run.tabs[0]!.subtotal = "28.00";
    run.tabs[0]!.total = "30.80";
    expect(audit(run).problemas).toEqual(["comanda com duas contas: Comanda 1"]);
  });

  it("no modo mesa, a mesa é o dono da conta", () => {
    const run = comandaRun();
    run.mode = "mesa";
    for (const c of run.confirmed) c.table = "3";
    for (const o of run.orders) o.table = "3";
    expect(audit(run).problemas).toEqual(["mesa com duas contas: Mesa 3"]);
  });

  it("duas contas abertas vistas durante a carga", () => {
    const run = comandaRun();
    run.duplicateOpenTabsSeen = ["Comanda 7"];
    expect(audit(run).problemas).toEqual(["duas contas abertas ao mesmo tempo: Comanda 7"]);
  });

  it("conta aberta no fim, subtotal errado e conta de outro turno", () => {
    const run = comandaRun();
    run.tabs[1]!.status = "OPEN";
    run.tabs[0]!.subtotal = "46.01";
    run.turn = { id: turnId, received: "50,60" };
    expect(audit(run).problemas).toEqual([
      "contas que não fecharam: b",
      "conta com subtotal diferente da soma dos pedidos: a",
    ]);
    const other = comandaRun();
    other.tabs[1]!.cashSessionId = "turno-2";
    expect(audit(other).problemas).toEqual(["conta fechada fora do turno: b"]);
  });

  it("total do turno diferente da soma das contas fechadas, e turno que não fechou", () => {
    const run = comandaRun();
    run.turn = { id: turnId, received: "R$ 60,49" };
    expect(audit(run).problemas).toEqual([
      "total do turno (R$ 60.49) diferente da soma das contas fechadas (R$ 60.50)",
    ]);
    run.turn = null;
    expect(audit(run).problemas).toEqual(["turno do caixa não fechou"]);
  });

  it("rodada sem pedido nenhum é problema, não sucesso", () => {
    expect(
      audit({ ...comandaRun(), confirmed: [], orders: [], tabs: [], turn: { id: turnId, received: "0,00" } })
        .problemas,
    ).toEqual(["nenhum pedido confirmado"]);
  });
});

describe("centavos e percentil", () => {
  it("lê o valor do banco, da resposta e da tela sem ponto flutuante", () => {
    expect(cents("28.00")).toBe(2800n);
    expect(cents("1234.5")).toBe(123450n);
    expect(cents("R$ 1.234,56")).toBe(123456n);
    expect(cents("30,80")).toBe(3080n);
    expect(cents("0.1")).toBe(10n);
    expect(() => cents("abc")).toThrow("valor em reais inválido");
    expect(brl(123456n)).toBe("1234.56");
    expect(brl(-5n)).toBe("-0.05");
  });

  it("percentil pela posição na lista ordenada", () => {
    const ms = [50, 10, 40, 20, 30, 60, 70, 80, 90, 100];
    expect(percentile(ms, 0.5)).toBe(60);
    expect(percentile(ms, 0.95)).toBe(100);
    expect(percentile([], 0.5)).toBeNull();
  });
});

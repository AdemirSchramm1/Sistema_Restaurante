import { describe, expect, it } from "vitest";
import {
  CARD_NUMBER_MAX,
  CARD_RANGE_BATCH,
  cardCodeFromScan,
  cardLabel,
  cardRange,
  formatCardNumber,
  numberRanges,
  isCardNumber,
  parseCardNumber,
  readCardInput,
} from "./tab-card";

const CODE = "Ab3_-Ab3_-Ab3_-Ab3_-Ab3_-Ab3_-Ab3_-Ab3_-xyz"; // 43 letras do base64url

describe("faixa de comandas (spec 021, US2-1)", () => {
  it("cria de 1 a 9999, até 500 de uma vez", () => {
    expect(CARD_NUMBER_MAX).toBe(9999);
    expect(CARD_RANGE_BATCH).toBe(500);
    expect(cardRange(45, 50)).toEqual({ ok: true, value: [45, 46, 47, 48, 49, 50] });
    expect(cardRange(7, 7)).toEqual({ ok: true, value: [7] });
    expect(cardRange(1, 500).ok && cardRange(1, 500)).toMatchObject({ value: { length: 500 } });
    expect(cardRange(9500, 9999).ok).toBe(true);
  });

  it("recusa fora da faixa, invertida, grande demais ou com número quebrado", () => {
    const refused = { ok: false, error: { code: "INVALID_CARD_RANGE" } };
    expect(cardRange(0, 10)).toEqual(refused);
    expect(cardRange(9999, 10000)).toEqual(refused);
    expect(cardRange(50, 45)).toEqual(refused);
    expect(cardRange(1, 501)).toEqual(refused);
    expect(cardRange(1.5, 3)).toEqual(refused);
    expect(cardRange(1, 2.5)).toEqual(refused);
    expect(cardRange(Number.NaN, 3)).toEqual(refused);
  });
});

describe("número da comanda (clarify Q5)", () => {
  it("tem pelo menos 3 dígitos", () => {
    expect(formatCardNumber(5)).toBe("005");
    expect(formatCardNumber(45)).toBe("045");
    expect(formatCardNumber(450)).toBe("450");
    expect(formatCardNumber(1234)).toBe("1234");
    expect(cardLabel(45)).toBe("Comanda 045");
    expect(cardLabel(1234)).toBe("Comanda 1234");
  });

  it("o número digitado acha a comanda com ou sem zeros à esquerda", () => {
    expect(parseCardNumber("45")).toBe(45);
    expect(parseCardNumber("045")).toBe(45);
    expect(parseCardNumber(" 45 ")).toBe(45);
    expect(parseCardNumber("9999")).toBe(9999);
    expect(parseCardNumber("1")).toBe(1);
  });

  it("número fora de 1 a 9999 ou com letra não é comanda", () => {
    for (const raw of ["0", "000", "10000", "4a", "a4", "-4", "4.5", "4,5", "", "  "])
      expect(parseCardNumber(raw), raw).toBeNull();
  });

  it("filtro pelo número (Contas fechadas e Vendas, US4-6): inteiro de 1 a 9999", () => {
    for (const n of [1, 45, 9999]) expect(isCardNumber(n), String(n)).toBe(true);
    for (const n of [0, -1, 10000, 4.5, Number.NaN, Number.POSITIVE_INFINITY])
      expect(isCardNumber(n), String(n)).toBe(false);
  });
});

describe("leitura da comanda (spec 021, R7)", () => {
  it("o QR code do cartão é o endereço /c/{código}, de qualquer servidor", () => {
    expect(cardCodeFromScan(`https://restaurante.app/c/${CODE}`)).toEqual({ ok: true, value: CODE });
    expect(cardCodeFromScan(`http://localhost:3000/c/${CODE}`)).toEqual({ ok: true, value: CODE });
    expect(cardCodeFromScan(`  https://outro.com.br/c/${CODE}\n`)).toEqual({ ok: true, value: CODE });
  });

  it("aceita o código sozinho e o endereço digitado por leitor USB em teclado ABNT2 (/ vira ;)", () => {
    expect(cardCodeFromScan(CODE)).toEqual({ ok: true, value: CODE });
    expect(cardCodeFromScan(`httpsÇ;;restaurante.app;c;${CODE}`)).toEqual({ ok: true, value: CODE });
  });

  it("o resto não é comanda, inclusive o QR code da mesa e o número", () => {
    const refused = { ok: false, error: { code: "NOT_A_CARD" } };
    expect(cardCodeFromScan(`https://restaurante.app/m/${CODE}`)).toEqual(refused);
    expect(cardCodeFromScan(`https://restaurante.app/c/${CODE}/x`)).toEqual(refused);
    expect(cardCodeFromScan(`https://restaurante.app/c/${CODE}a`)).toEqual(refused);
    expect(cardCodeFromScan(`https://restaurante.app/xc/${CODE}`)).toEqual(refused);
    expect(cardCodeFromScan(`https://restaurante.app/c/${CODE.slice(1)}`)).toEqual(refused);
    expect(cardCodeFromScan(`${CODE}!`)).toEqual(refused);
    expect(cardCodeFromScan("45")).toEqual(refused);
    expect(cardCodeFromScan("")).toEqual(refused);
  });

  it("no garçom e no caixa vale também o número digitado", () => {
    expect(readCardInput("045")).toEqual({ ok: true, value: { number: 45 } });
    expect(readCardInput(` https://restaurante.app/c/${CODE} `)).toEqual({ ok: true, value: { code: CODE } });
    expect(readCardInput("Comanda 45")).toEqual({ ok: false, error: { code: "NOT_A_CARD" } });
  });
});

describe("faixas de números (spec 021, US2-1)", () => {
  it('junta os seguidos: "45 a 50, 52"', () => {
    expect(numberRanges([45, 46, 47, 48, 49, 50, 52])).toBe("45 a 50, 52");
    expect(numberRanges([52, 45, 47, 46])).toBe("45 a 47, 52");
    expect(numberRanges([7])).toBe("7");
    expect(numberRanges([1, 3, 5])).toBe("1, 3, 5");
    expect(numberRanges([9, 10])).toBe("9 a 10");
    expect(numberRanges([])).toBe("");
  });
});

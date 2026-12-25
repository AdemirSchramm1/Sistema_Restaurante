import { describe, it, expect } from "vitest";
import { openCardsText, openTabsText } from "./close-warnings";

describe("avisos do fechamento com contas abertas (spec 014, US4-5; spec 021, US4-6)", () => {
  it("aviso das mesas com conta aberta, no singular e no plural (US4-5)", () => {
    expect(openTabsText(3)).toBe(
      "3 mesas ainda têm conta aberta. Os pagamentos delas vão entrar no próximo turno.",
    );
    expect(openTabsText(1)).toBe(
      "1 mesa ainda tem conta aberta. Os pagamentos dela vão entrar no próximo turno.",
    );
  });

  it("aviso das comandas com conta aberta, no singular e no plural", () => {
    expect(openCardsText(3)).toBe(
      "3 comandas ainda têm conta aberta. Os pagamentos delas vão entrar no próximo turno.",
    );
    expect(openCardsText(1)).toBe(
      "1 comanda ainda tem conta aberta. Os pagamentos dela vão entrar no próximo turno.",
    );
  });
});

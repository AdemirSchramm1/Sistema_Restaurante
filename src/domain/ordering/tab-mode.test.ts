import { describe, expect, it } from "vitest";
import { TAB_MODES, TAB_MODE_LABELS, checkModeChange, orderFitsMode } from "./tab-mode";

describe("modo de conta (spec 021, FR-001)", () => {
  it('"Conta por mesa" (padrão) ou "Comanda"', () => {
    expect(TAB_MODES).toEqual(["TABLE", "CARD"]);
    expect(TAB_MODE_LABELS).toEqual({ TABLE: "Conta por mesa", CARD: "Comanda" });
  });

  it("troca quando não há conta aberta", () => {
    expect(checkModeChange("TABLE", "CARD", 0)).toEqual({ ok: true, value: true });
    expect(checkModeChange("CARD", "TABLE", 0)).toEqual({ ok: true, value: true });
  });

  it("recusa com conta ou comanda aberta, dizendo quantas", () => {
    expect(checkModeChange("TABLE", "CARD", 1)).toEqual({
      ok: false,
      error: { code: "OPEN_TABS_EXIST", details: { open: 1 } },
    });
    expect(checkModeChange("CARD", "TABLE", 3)).toEqual({
      ok: false,
      error: { code: "OPEN_TABS_EXIST", details: { open: 3 } },
    });
  });

  it("o mesmo modo não é troca", () => {
    expect(checkModeChange("CARD", "CARD", 0)).toEqual({
      ok: false,
      error: { code: "NO_CHANGE", details: { tabMode: "CARD" } },
    });
  });

  it("o pedido cabe no modo: sem comanda no modo mesa, com comanda no modo Comanda", () => {
    expect(orderFitsMode("TABLE", null)).toBe(true);
    expect(orderFitsMode("TABLE", "card-1")).toBe(false);
    expect(orderFitsMode("CARD", "card-1")).toBe(true);
    expect(orderFitsMode("CARD", null)).toBe(false);
  });
});

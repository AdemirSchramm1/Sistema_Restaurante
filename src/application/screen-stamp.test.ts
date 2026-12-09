import { describe, expect, it } from "vitest";
import { STAMPED_SCREENS, isStampedScreen } from "./screen-stamp";

/** Spec 020, US4: a rota do carimbo só aceita as telas que se atualizam sozinhas. */
describe("isStampedScreen", () => {
  it("aceita as cinco telas com carimbo e recusa o resto", () => {
    expect(STAMPED_SCREENS.filter(isStampedScreen)).toEqual([
      "cozinha",
      "garcom",
      "lancar",
      "caixa",
      "conta",
    ]);
    for (const other of ["estoque", "", "Caixa", "toString"]) expect(isStampedScreen(other)).toBe(false);
  });
});

import { err, ok, type Result } from "../shared/result";

/**
 * Modo de conta do restaurante (spec 021, FR-001): "Comanda" (uma conta por pessoa, no cartão; padrão
 * do restaurante novo desde 2026-12-04) ou "Conta por mesa" (specs 011 e 014).
 */
export const TAB_MODES = ["TABLE", "CARD"] as const;
export type TabMode = (typeof TAB_MODES)[number];

export const TAB_MODE_LABELS: Record<TabMode, string> = {
  TABLE: "Conta por mesa",
  CARD: "Comanda",
};

/** A troca só acontece sem nenhuma conta aberta, de mesa ou de comanda. */
export function checkModeChange(current: TabMode, next: TabMode, open: number): Result<true> {
  if (current === next) return err("NO_CHANGE", undefined, { tabMode: next });
  if (open > 0) return err("OPEN_TABS_EXIST", undefined, { open });
  return ok(true);
}

/** O pedido cabe no modo: sem comanda no modo mesa, com comanda no modo Comanda. */
export const orderFitsMode = (mode: TabMode, cardId: string | null): boolean =>
  (mode === "CARD") === (cardId !== null);

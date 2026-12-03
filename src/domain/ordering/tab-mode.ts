import { err, type Result } from "../shared/result";

export const TAB_MODES = [] as const;
export type TabMode = "TABLE" | "CARD";
export const TAB_MODE_LABELS = {};
export const checkModeChange = (_from: TabMode, _to: TabMode, _open: number): Result<true> =>
  err("VALIDATION");
export const orderFitsMode = (_mode: TabMode, _cardId: string | null): boolean => false;

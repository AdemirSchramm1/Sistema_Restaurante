import { err, type Result } from "../shared/result";

export const CARD_NUMBER_MAX = 0;
export const CARD_RANGE_BATCH = 0;
export const cardRange = (_from: number, _to: number): Result<number[]> => err("VALIDATION");
export const formatCardNumber = (_n: number): string => "";
export const cardLabel = (_n: number): string => "";
export const parseCardNumber = (_raw: string): number | null => -1;
export const cardCodeFromScan = (_raw: string): Result<string> => err("VALIDATION");
export const readCardInput = (_raw: string): Result<{ number: number } | { code: string }> =>
  err("VALIDATION");
export const numberRanges = (_numbers: number[]): string => "-";

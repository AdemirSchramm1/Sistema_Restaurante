import { err, ok, type Result } from "../shared/result";

/** Comanda individual (spec 021, FR-004): números de 1 a 9999, criados até 500 de uma vez. */
export const CARD_NUMBER_MAX = 9999;
export const CARD_RANGE_BATCH = 500;

/** "Criar comandas" de `from` a `to` (spec 021, US2-1). */
export function cardRange(from: number, to: number): Result<number[]> {
  const valid =
    Number.isInteger(from) &&
    Number.isInteger(to) &&
    from >= 1 &&
    to <= CARD_NUMBER_MAX &&
    from <= to &&
    to - from + 1 <= CARD_RANGE_BATCH;
  if (!valid) return err("INVALID_CARD_RANGE");
  return ok(Array.from({ length: to - from + 1 }, (_, i) => from + i));
}

/** Pelo menos 3 dígitos: 45 → "045"; 1234 → "1234" (clarify Q5). */
export const formatCardNumber = (n: number): string => String(n).padStart(3, "0");

/** "Comanda 045". */
export const cardLabel = (n: number): string => `Comanda ${formatCardNumber(n)}`;

/** Número de comanda: inteiro de 1 a 9999 (o filtro de Contas fechadas e Vendas, US4-6). */
export const isCardNumber = (n: number): boolean => Number.isInteger(n) && n >= 1 && n <= CARD_NUMBER_MAX;

/** Número digitado: "45", "045" e " 45 " acham a Comanda 045; fora de 1 a 9999 não é comanda. */
export function parseCardNumber(raw: string): number | null {
  const text = raw.trim();
  if (!/^\d+$/.test(text)) return null;
  const n = Number.parseInt(text, 10);
  return isCardNumber(n) ? n : null;
}

/** O código do cartão: 32 bytes aleatórios em base64url, como o QR code da mesa (research R3). */
const CODE = /^[A-Za-z0-9_-]{43}$/;
/**
 * O endereço `/c/{código}` do QR code, de qualquer servidor. O leitor USB digita como teclado; com o
 * computador em ABNT2 e o leitor em inglês, a barra chega como ";" (research R7).
 */
const CARD_URL = /[/;]c[/;]([A-Za-z0-9_-]{43})$/;

/** O que a câmera ou o leitor leu: o código do cartão, ou "Este QR code não é de uma comanda." */
export function cardCodeFromScan(raw: string): Result<string> {
  const text = raw.trim();
  if (CODE.test(text)) return ok(text);
  const url = CARD_URL.exec(text);
  return url ? ok(url[1]!) : err("NOT_A_CARD");
}

export type CardInput = { number: number } | { code: string };

/** Garçom e caixa: a leitura do cartão ou o número digitado (o tablet só aceita a leitura). */
export function readCardInput(raw: string): Result<CardInput> {
  const number = parseCardNumber(raw);
  if (number !== null) return ok({ number });
  const code = cardCodeFromScan(raw);
  return code.ok ? ok({ code: code.value }) : code;
}

/** "45 a 50, 52": os números em ordem, com os seguidos juntos. */
export function numberRanges(numbers: readonly number[]): string {
  const sorted = [...numbers].sort((a, b) => a - b);
  const runs: [number, number][] = [];
  for (const n of sorted) {
    const last = runs.at(-1);
    if (last && n === last[1] + 1) last[1] = n;
    else runs.push([n, n]);
  }
  return runs.map(([a, b]) => (a === b ? String(a) : `${a} a ${b}`)).join(", ");
}

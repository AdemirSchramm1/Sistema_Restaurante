import { cardCodeFromScan } from "@/domain/ordering/tab-card";

/**
 * Rajada do leitor USB (spec 021, US4-1): o leitor "digita" o endereço do cartão como um teclado,
 * com poucos ms entre as teclas, e termina com Enter. Uma pessoa leva bem mais de 50 ms entre uma
 * tecla e outra, então o que vem depois de uma pausa começa uma rajada nova.
 */

/** Maior intervalo entre duas teclas da mesma rajada. */
export const SCAN_GAP_MS = 50;
/** O endereço do cartão tem mais que isto (só o código tem 43 caracteres). */
const SCAN_MIN_LENGTH = 20;

export type Burst = { text: string; started: number; last: number };

/** Uma tecla de caractere às `at` ms: continua a rajada ou começa outra depois de uma pausa. */
export function nextBurst(b: Burst | null, key: string, at: number): Burst {
  if (!b || at - b.last > SCAN_GAP_MS) return { text: key, started: at, last: at };
  return { text: b.text + key, started: b.started, last: at };
}

/** No Enter às `at` ms: o código do cartão, se a rajada foi uma leitura dele; senão, nulo. */
export function burstCode(b: Burst | null, at: number): string | null {
  if (!b || at - b.last > SCAN_GAP_MS || b.text.length < SCAN_MIN_LENGTH) return null;
  const code = cardCodeFromScan(b.text);
  return code.ok ? code.value : null;
}

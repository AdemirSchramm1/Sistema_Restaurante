import type { AttemptRule } from "../access/attempt-limits";

const MINUTE = 60;
const HOUR = 60 * MINUTE;

/**
 * Limites das leituras de QR code (spec 028, FR-001), pensados no salão cheio de sábado à noite: a
 * comanda é de uma pessoa (que relê a cada 20 minutos, às vezes com um amigo); a mesa de 12 pessoas
 * lendo umas 3 vezes por hora; o tablet só se liga de novo quando trocam o aparelho. O IP é alto
 * porque o salão inteiro no Wi-Fi do restaurante sai com o mesmo IP: segura robô, não cliente.
 */
export const SCAN_LIMITS = {
  /** Por comanda (código impresso): com 10 pedidos por acesso, no máximo 100 pedidos por hora. */
  cardScan: { windowSeconds: HOUR, max: 10 },
  /** Por mesa (QR code da mesa). */
  tableScan: { windowSeconds: HOUR, max: 40 },
  /** Por link do tablet. O próprio tablet abrindo o link de novo não fica de fora. */
  tabletLink: { windowSeconds: HOUR, max: 10 },
  /**
   * Por IP, somando as três leituras. O pico de um salão de 200 pessoas é de umas 30 por minuto (cada
   * uma relendo a cada 20 a 30 minutos, mais a chegada das mesas). A carga real (`carga.mjs`), que
   * espreme a noite em 4 minutos, faz 116 leituras no primeiro minuto: o limite é o dobro disso.
   */
  scanByIp: { windowSeconds: MINUTE, max: 240 },
} as const satisfies Record<string, AttemptRule>;

export type ScanLimitName = Exclude<keyof typeof SCAN_LIMITS, "scanByIp">;

export type LimitEntry = { key: string; rule: AttemptRule };

/**
 * As chaves de uma leitura (FR-002, FR-003): o hash do código e o IP. Sem IP, só o código: fora da
 * Vercel, um balde "desconhecido" único barraria o salão inteiro.
 */
export function scanLimitEntries(limit: ScanLimitName, codeHash: string, ip: string | null): LimitEntry[] {
  const entries: LimitEntry[] = [{ key: `${limit}:${codeHash}`, rule: SCAN_LIMITS[limit] }];
  const cleanIp = ip?.trim();
  if (cleanIp) entries.push({ key: `scanByIp:${cleanIp}`, rule: SCAN_LIMITS.scanByIp });
  return entries;
}

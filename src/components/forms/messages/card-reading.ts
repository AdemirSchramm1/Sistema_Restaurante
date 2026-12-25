import type { ErrorCode } from "@/domain/shared/result";

/**
 * Leitura da comanda no navegador (spec 021): o número digitado no Ler comanda do Caixa e na etapa
 * do garçom, e o QR code lido pela câmera ou pelo leitor. O navegador confere antes de perguntar ao
 * servidor; o resto da comanda (comanda inativa, sem consumo…) chega pronto do servidor.
 */
export const CARD_READING_MESSAGES = {
  INVALID_CARD_NUMBER: "Digite o número da comanda, de 1 a 9999.",
  NOT_A_CARD: "Este QR code não é de uma comanda.",
} as const satisfies Partial<Record<ErrorCode, string>>;

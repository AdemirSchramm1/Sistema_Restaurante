import type { DomainError, ErrorCode } from "@/domain/shared/result";

/**
 * Fotos do cardápio e da aparência (specs 013 e 016): o navegador confere e reduz a foto antes de
 * enviar e diz na hora o que não serve. A resposta do envio já chega com a mensagem pronta.
 */
export const PHOTO_MESSAGES = {
  PHOTO_TYPE: "Use uma foto JPG, PNG ou WebP.",
  PHOTO_TOO_BIG: "A foto pode ter até 10 MB.",
  PHOTO_TOO_SMALL: "Essa foto é pequena e vai ficar borrada no cardápio. Use uma foto de pelo menos 600 px.",
  PHOTO_STORAGE_FAILED: "Não foi possível enviar a foto. Tente de novo.",
  PHOTO_PREPARE_FAILED: "Não foi possível preparar a foto neste aparelho. Use uma foto menor que 4 MB.",
} as const satisfies Partial<Record<ErrorCode, string>>;

const messages: Partial<Record<ErrorCode, string>> = PHOTO_MESSAGES;

/** O logo e a capa (spec 016) têm mínimos próprios; o formato vem no detalhe do erro. */
export function photoMessage(error: DomainError): string {
  const kind = error.code === "PHOTO_TOO_SMALL" ? error.details?.kind : undefined;
  if (kind === "LOGO") return "O logo precisa ter pelo menos 200 px no lado menor.";
  if (kind === "COVER") return "A foto de capa precisa ter pelo menos 1200 px de largura.";
  return messages[error.code] ?? "Algo deu errado.";
}

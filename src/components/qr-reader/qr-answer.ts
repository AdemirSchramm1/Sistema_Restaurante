/**
 * A leitura de um quadro com o jsQR, igual na thread principal e no Web Worker (validação da 021,
 * B3.2). Sem import do jsQR: quem chama passa a função, para o jsQR só carregar onde vai rodar.
 */

export type JsQr = typeof import("jsqr").default;

/** Um quadro da câmera em RGBA, como o canvas devolve em `getImageData`. */
export type Frame = { data: Uint8ClampedArray; width: number; height: number };

/** O pedido ao worker: o quadro e um número para casar a resposta. */
export type QrRequest = Frame & { id: number };

/** A resposta do worker: o texto lido (ou nulo), ou erro do jsQR naquele quadro. */
export type QrAnswer = { id: number; text: string | null } | { id: number; error: true };

/** O texto do QR code do quadro, ou nulo quando não há. */
export function readQr(jsQR: JsQr, { data, width, height }: Frame): string | null {
  // O cartão é preto no branco: sem tentar a imagem invertida, cada quadro sai mais rápido.
  return jsQR(data, width, height, { inversionAttempts: "dontInvert" })?.data ?? null;
}

/** O que o worker responde a um pedido. Erro do jsQR não derruba o worker: vira resposta de erro. */
export function answer(jsQR: JsQr, request: QrRequest): QrAnswer {
  try {
    return { id: request.id, text: readQr(jsQR, request) };
  } catch {
    return { id: request.id, error: true };
  }
}

/**
 * Leitura do QR code de um quadro da câmera (spec 021, research R6): o `BarcodeDetector` do
 * navegador quando ele lê `qr_code` (Chrome do Android e do computador), senão o jsQR, carregado
 * com `import()` só aqui (Safari do iPad). Trocar de biblioteca é mudar só este arquivo.
 */

/** Um quadro da câmera em RGBA, como o canvas devolve em `getImageData`. */
export type Frame = { data: Uint8ClampedArray; width: number; height: number };

/** O texto do QR code do quadro, ou nulo quando não há. */
export type Decoder = (frame: Frame) => Promise<string | null>;

/** O que o código usa do `BarcodeDetector` (Shape Detection API). */
export type DetectorClass = {
  new (options: { formats: string[] }): { detect(source: Frame): Promise<{ rawValue: string }[]> };
  getSupportedFormats(): Promise<string[]>;
};

type JsQr = typeof import("jsqr").default;

const browserDetector = () => (globalThis as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
const importJsQr = () => import("jsqr").then((m) => m.default);

export async function loadDecoder(
  detector: DetectorClass | undefined = browserDetector(),
  loadJsQr: () => Promise<JsQr> = importJsQr,
): Promise<Decoder> {
  const formats = detector ? await detector.getSupportedFormats().catch(() => [] as string[]) : [];
  if (detector && formats.includes("qr_code")) {
    const reader = new detector({ formats: ["qr_code"] });
    return async (frame) => (await reader.detect(frame))[0]?.rawValue ?? null;
  }
  const jsQR = await loadJsQr();
  // O cartão é preto no branco: sem tentar a imagem invertida, cada quadro sai mais rápido.
  return async (frame) =>
    jsQR(frame.data, frame.width, frame.height, { inversionAttempts: "dontInvert" })?.data ?? null;
}

/**
 * Leitura do QR code de um quadro da câmera (spec 021, research R6): o `BarcodeDetector` do
 * navegador quando ele lê `qr_code` (Chrome do Android e do computador), senão o jsQR (Safari do
 * iPad). O jsQR roda num Web Worker (validação da 021, B3.2): com a CPU 4x mais lenta, cada quadro
 * custava uns 100 ms na thread principal, a cada 150 ms. O quadro vai para o worker transferido, sem
 * cópia. Sem worker, ou se ele falha, o jsQR volta para a thread principal, carregado com `import()`
 * só aí. Trocar de biblioteca é mudar só este arquivo e `qr-answer.ts`.
 */
import { readQr, type Frame, type JsQr, type QrAnswer } from "./qr-answer";

export type { Frame } from "./qr-answer";

/**
 * O texto do QR code do quadro, ou nulo quando não há. `close` solta o que o decodificador segura (o
 * worker); depois dele, nenhuma leitura mais.
 */
export type Decoder = ((frame: Frame) => Promise<string | null>) & { close?: () => void };

/** O que o código usa do `BarcodeDetector` (Shape Detection API). */
export type DetectorClass = {
  new (options: { formats: string[] }): { detect(source: Frame): Promise<{ rawValue: string }[]> };
  getSupportedFormats(): Promise<string[]>;
};

/** O que o código usa do `Worker`. */
export type QrWorker = Pick<Worker, "postMessage" | "addEventListener" | "terminate">;

/**
 * Sem resposta do worker em 3 s, ele é dado como quebrado. Um quadro leva no máximo uns 200 ms com a
 * CPU 6x mais lenta.
 */
export const WORKER_TIMEOUT_MS = 3000;

const browserDetector = () => (globalThis as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
const importJsQr = () => import("jsqr").then((m) => m.default);
// O `new Worker(new URL(...))` escrito assim é o que o empacotador reconhece e separa num arquivo. O
// Turbopack monta um worker clássico, que carrega os pedaços com `importScripts` (ele descarta
// `type: "module"`): funciona no Safari do iPadOS 15.
const browserWorker = (): QrWorker | undefined =>
  typeof Worker === "undefined" ? undefined : new Worker(new URL("./qr-worker.ts", import.meta.url));

export async function loadDecoder(
  detector: DetectorClass | undefined = browserDetector(),
  loadJsQr: () => Promise<JsQr> = importJsQr,
  createWorker: () => QrWorker | undefined = browserWorker,
): Promise<Decoder> {
  const formats = detector ? await detector.getSupportedFormats().catch(() => [] as string[]) : [];
  if (detector && formats.includes("qr_code")) {
    const reader = new detector({ formats: ["qr_code"] });
    return async (frame) => (await reader.detect(frame))[0]?.rawValue ?? null;
  }
  let jsQR: Promise<JsQr> | undefined;
  const onMainThread = async (frame: Frame) => readQr(await (jsQR ??= loadJsQr()), frame);
  let worker: QrWorker | undefined;
  try {
    worker = createWorker();
  } catch {
    // Worker proibido ou sem suporte: fica na thread principal.
  }
  if (!worker) {
    await (jsQR ??= loadJsQr());
    return onMainThread;
  }
  return inWorker(worker, onMainThread);
}

type Pending = {
  frame: Frame;
  resolve: (text: string | null | Promise<string | null>) => void;
  reject: (e: Error) => void;
};

/** Lê no worker; quando ele quebra, termina ele e passa a ler com `fallback`. */
function inWorker(worker: QrWorker, fallback: (frame: Frame) => Promise<string | null>): Decoder {
  const pending = new Map<number, Pending>();
  let next = 0;
  let broken = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  /** Termina o worker. O quadro que ainda não foi (`byteLength`) é lido pelo `fallback`. */
  const giveUp = () => {
    if (broken) return;
    broken = true;
    clearTimeout(timer);
    worker.terminate();
    for (const p of pending.values()) p.resolve(p.frame.data.byteLength ? fallback(p.frame) : null);
    pending.clear();
  };
  const watch = () => {
    clearTimeout(timer);
    if (pending.size) timer = setTimeout(giveUp, WORKER_TIMEOUT_MS);
  };

  worker.addEventListener("message", (event: MessageEvent<QrAnswer>) => {
    const p = pending.get(event.data.id);
    if (!p) return;
    pending.delete(event.data.id);
    watch();
    if ("error" in event.data) p.reject(new Error("O jsQR falhou neste quadro."));
    else p.resolve(event.data.text);
  });
  worker.addEventListener("error", giveUp);
  worker.addEventListener("messageerror", giveUp);

  const decode: Decoder = (frame) => {
    if (broken) return fallback(frame);
    return new Promise((resolve, reject) => {
      const id = next++;
      pending.set(id, { frame, resolve, reject });
      try {
        // A lista de transferência passa o buffer do quadro ao worker sem copiar.
        worker.postMessage({ id, data: frame.data, width: frame.width, height: frame.height }, [
          frame.data.buffer,
        ]);
        watch();
      } catch {
        giveUp();
      }
    });
  };
  decode.close = giveUp;
  return decode;
}

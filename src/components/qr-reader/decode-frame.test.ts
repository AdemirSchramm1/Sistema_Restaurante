import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { loadDecoder, WORKER_TIMEOUT_MS, type DetectorClass, type QrWorker } from "./decode-frame";
import { answer, type QrRequest } from "./qr-answer";
import { qrFrame } from "../../../tests/support/qr-video";

/** Spec 021, R6 (T028): o leitor do aparelho, ou o jsQR carregado só quando falta. */

const text = `https://app.exemplo.com.br/c/${"Ab3_-".repeat(8)}xyz`;
const blank = { data: new Uint8ClampedArray(64 * 64 * 4).fill(255), width: 64, height: 64 };
const jsqr = () => import("jsqr").then((m) => m.default);

/** `BarcodeDetector` falso, com os formatos dados e o que `detect` acha. */
function detector(formats: Promise<string[]>, found: { rawValue: string }[] = []) {
  const made: { formats: string[] }[] = [];
  const detect = vi.fn(async () => found);
  const Detector = class {
    constructor(options: { formats: string[] }) {
      made.push(options);
    }
    detect = detect;
    static getSupportedFormats = () => formats;
  } satisfies DetectorClass;
  return { Detector, detect, made };
}

describe("decodificar um quadro da câmera (spec 021, R6)", () => {
  it("sem BarcodeDetector, carrega o jsQR uma vez e lê o QR code do quadro", async () => {
    const load = vi.fn(jsqr);
    const decode = await loadDecoder(undefined, load);
    expect(load).toHaveBeenCalledTimes(1);
    expect(await decode(qrFrame(text))).toBe(text);
    expect(await decode(blank)).toBeNull();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("com o BarcodeDetector lendo qr_code, usa ele e não carrega o jsQR", async () => {
    const { Detector, detect, made } = detector(Promise.resolve(["ean_13", "qr_code"]), [
      { rawValue: "lido" },
    ]);
    const load = vi.fn(jsqr);
    const decode = await loadDecoder(Detector, load);
    const frame = qrFrame(text);
    expect(await decode(frame)).toBe("lido");
    expect(detect).toHaveBeenCalledWith(frame);
    expect(made).toEqual([{ formats: ["qr_code"] }]);
    expect(load).not.toHaveBeenCalled();
  });

  it("quadro sem QR code no BarcodeDetector: nada lido", async () => {
    const { Detector } = detector(Promise.resolve(["qr_code"]), []);
    expect(await (await loadDecoder(Detector, vi.fn(jsqr)))(blank)).toBeNull();
  });

  it("BarcodeDetector sem qr_code, ou que falha ao dizer os formatos: fica com o jsQR", async () => {
    for (const formats of [Promise.resolve(["ean_13"]), Promise.reject(new Error("sem suporte"))]) {
      const { Detector, made } = detector(formats);
      const load = vi.fn(jsqr);
      const decode = await loadDecoder(Detector, load);
      expect(await decode(qrFrame(text))).toBe(text);
      expect(made).toEqual([]);
      expect(load).toHaveBeenCalledTimes(1);
    }
  });

  it("sem argumentos: o BarcodeDetector do navegador, e aqui (Node) o jsQR", async () => {
    expect(await (await loadDecoder())(qrFrame(text))).toBe(text);
  });
});

/**
 * Validação da 021 (B3.2): sem BarcodeDetector, o jsQR roda num Web Worker. O quadro vai para o
 * worker transferido (sem cópia) e a thread principal fica livre para os toques. Se o worker não
 * existe, não carrega, quebra ou não responde, a leitura volta para a thread principal.
 */
describe("decodificar no Web Worker (validação da 021, B3.2)", () => {
  type Listener = (event: { data?: unknown }) => void;

  /**
   * Worker falso que responde como o de verdade (`answer` com o jsQR), numa tarefa à parte. A
   * mensagem passa por `structuredClone` com a lista de transferência, como no navegador: o buffer
   * transferido fica vazio do lado de quem mandou.
   */
  class FakeWorker {
    static made: FakeWorker[] = [];
    listeners: Record<string, Listener[]> = {};
    sent: { message: unknown; transfer: Transferable[] }[] = [];
    terminated = false;
    /** `silent`: não responde nunca. `broken`: o jsQR do worker lança erro. */
    mode: "ok" | "silent" | "broken" = "ok";
    constructor() {
      FakeWorker.made.push(this);
    }
    addEventListener(type: string, fn: Listener) {
      (this.listeners[type] ??= []).push(fn);
    }
    emit(type: string, event: { data?: unknown } = {}) {
      for (const fn of this.listeners[type] ?? []) fn(event);
    }
    postMessage(message: unknown, transfer: Transferable[]) {
      this.sent.push({ message, transfer });
      const copy = structuredClone(message, { transfer }) as QrRequest;
      if (this.mode === "silent") return;
      void jsqr().then((jsQR) =>
        setTimeout(() => {
          if (this.terminated) return;
          const read: typeof jsQR =
            this.mode === "broken"
              ? () => {
                  throw new Error("jsQR");
                }
              : jsQR;
          this.emit("message", { data: answer(read, copy) });
        }, 0),
      );
    }
    terminate() {
      this.terminated = true;
    }
  }

  const make = () => new FakeWorker() as unknown as QrWorker;
  /** O worker que o decodificador criou. */
  const created = () => {
    expect(FakeWorker.made).toHaveLength(1);
    return FakeWorker.made[0]!;
  };

  beforeEach(() => {
    FakeWorker.made = [];
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("manda o quadro ao worker sem cópia e lê a resposta; o jsQR não carrega na thread principal", async () => {
    const load = vi.fn(jsqr);
    const decode = await loadDecoder(undefined, load, make);
    expect(FakeWorker.made).toHaveLength(1);
    const frame = qrFrame(text);
    const buffer = frame.data.buffer;
    expect(await decode(frame)).toBe(text);
    const { message, transfer } = created().sent[0]!;
    expect(transfer).toEqual([buffer]);
    expect(message).toMatchObject({ width: 320, height: 240 });
    // Transferido, não copiado: o quadro da thread principal ficou vazio.
    expect(buffer.byteLength).toBe(0);
    expect(await decode({ ...blank, data: blank.data.slice() })).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it("várias leituras seguidas: cada resposta volta para o seu quadro", async () => {
    const decode = await loadDecoder(undefined, vi.fn(jsqr), make);
    const other = `${text}-2`;
    const answers = await Promise.all([
      decode(qrFrame(text)),
      decode({ ...blank, data: blank.data.slice() }),
      decode(qrFrame(other)),
    ]);
    expect(answers).toEqual([text, null, other]);
  });

  it("com BarcodeDetector lendo qr_code, não cria worker", async () => {
    const { Detector } = detector(Promise.resolve(["qr_code"]), [{ rawValue: "lido" }]);
    expect(await (await loadDecoder(Detector, vi.fn(jsqr), make))(qrFrame(text))).toBe("lido");
    expect(FakeWorker.made).toHaveLength(0);
  });

  it("sem Worker no navegador, ou o worker não pode ser criado: lê na thread principal", async () => {
    for (const create of [
      () => undefined,
      () => {
        throw new DOMException("x", "SecurityError");
      },
    ]) {
      const load = vi.fn(jsqr);
      const decode = await loadDecoder(undefined, load, create);
      expect(await decode(qrFrame(text))).toBe(text);
      expect(load).toHaveBeenCalledTimes(1);
    }
  });

  it("o worker não carrega (evento error): termina ele e lê na thread principal", async () => {
    const load = vi.fn(jsqr);
    const decode = await loadDecoder(undefined, load, make);
    const worker = created();
    worker.emit("error");
    expect(worker.terminated).toBe(true);
    expect(await decode(qrFrame(text))).toBe(text);
    expect(await decode(qrFrame(text))).toBe(text);
    expect(worker.sent).toHaveLength(0);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("o worker quebra no meio de uma leitura: aquele quadro sai vazio e os próximos vão à thread principal", async () => {
    const decode = await loadDecoder(undefined, vi.fn(jsqr), make);
    const worker = created();
    worker.mode = "silent";
    const pending = decode(qrFrame(text));
    worker.emit("messageerror");
    expect(await pending).toBeNull();
    expect(await decode(qrFrame(text))).toBe(text);
    expect(worker.sent).toHaveLength(1);
  });

  it("quadro que não pôde ser mandado ao worker: lido na thread principal, com o mesmo quadro", async () => {
    const decode = await loadDecoder(undefined, vi.fn(jsqr), make);
    const worker = created();
    worker.postMessage = () => {
      throw new DOMException("x", "DataCloneError");
    };
    expect(await decode(qrFrame(text))).toBe(text);
    expect(worker.terminated).toBe(true);
  });

  it(`o worker não responde em ${WORKER_TIMEOUT_MS} ms: termina ele e segue na thread principal`, async () => {
    vi.useFakeTimers();
    const decode = await loadDecoder(undefined, vi.fn(jsqr), make);
    const worker = created();
    worker.mode = "silent";
    const pending = decode(qrFrame(text));
    await vi.advanceTimersByTimeAsync(WORKER_TIMEOUT_MS - 1);
    expect(worker.terminated).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toBeNull();
    expect(worker.terminated).toBe(true);
    vi.useRealTimers();
    expect(await decode(qrFrame(text))).toBe(text);
  });

  it("erro do jsQR dentro do worker: aquele quadro falha (o leitor conta o erro) e o worker continua", async () => {
    const decode = await loadDecoder(undefined, vi.fn(jsqr), make);
    const worker = created();
    worker.mode = "broken";
    await expect(decode(qrFrame(text))).rejects.toThrow();
    expect(worker.terminated).toBe(false);
    worker.mode = "ok";
    expect(await decode(qrFrame(text))).toBe(text);
  });

  it("close termina o worker e solta a leitura que estava no meio", async () => {
    const decode = await loadDecoder(undefined, vi.fn(jsqr), make);
    const worker = created();
    worker.mode = "silent";
    const pending = decode(qrFrame(text));
    decode.close?.();
    expect(worker.terminated).toBe(true);
    expect(await pending).toBeNull();
  });
  it("worker que já quebrou não é terminado de novo ao fechar", async () => {
    const decode = await loadDecoder(undefined, vi.fn(jsqr), make);
    const worker = created();
    const terminate = vi.spyOn(worker, "terminate");
    worker.emit("error");
    decode.close?.();
    worker.emit("messageerror");
    expect(terminate).toHaveBeenCalledTimes(1);
  });

  it("resposta que não casa com nenhum quadro pendente é ignorada", async () => {
    const decode = await loadDecoder(undefined, vi.fn(jsqr), make);
    const worker = created();
    worker.emit("message", { data: { id: 99, text: "outro" } });
    expect(await decode(qrFrame(text))).toBe(text);
  });
});

describe("o worker do navegador (validação da 021, B3.2)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("com Worker no navegador, cria o worker do arquivo qr-worker", async () => {
    const urls: string[] = [];
    vi.stubGlobal(
      "Worker",
      class {
        constructor(url: URL) {
          urls.push(String(url));
        }
        addEventListener() {}
        postMessage() {}
        terminate() {}
      },
    );
    await loadDecoder(undefined, vi.fn(jsqr));
    expect(urls).toHaveLength(1);
    expect(urls[0]).toMatch(/\/qr-worker\.ts$/);
  });

  it("o arquivo do worker responde cada quadro com o jsQR", async () => {
    let listener: (event: { data: QrRequest }) => void = () => undefined;
    const postMessage = vi.fn();
    vi.stubGlobal("addEventListener", (type: string, fn: typeof listener) => {
      if (type === "message") listener = fn;
    });
    vi.stubGlobal("postMessage", postMessage);
    await import("./qr-worker");
    listener({ data: { id: 3, ...qrFrame(text) } });
    expect(postMessage).toHaveBeenCalledWith({ id: 3, text });
  });
});

describe("a resposta do worker (validação da 021, B3.2)", () => {
  it("lê o QR code do quadro e devolve com o mesmo número do pedido", async () => {
    const jsQR = await jsqr();
    expect(answer(jsQR, { id: 7, ...qrFrame(text) })).toEqual({ id: 7, text });
    expect(answer(jsQR, { id: 8, ...blank })).toEqual({ id: 8, text: null });
  });

  it("erro do jsQR vira resposta de erro, sem derrubar o worker", () => {
    const fail = () => {
      throw new Error("jsQR");
    };
    expect(answer(fail, { id: 9, ...blank })).toEqual({ id: 9, error: true });
  });
});

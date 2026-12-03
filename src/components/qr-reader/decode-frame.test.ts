import { describe, it, expect, vi } from "vitest";
import { loadDecoder, type DetectorClass } from "./decode-frame";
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

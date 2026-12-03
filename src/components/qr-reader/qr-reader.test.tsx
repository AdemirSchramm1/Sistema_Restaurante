// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { QrReader } from "./qr-reader";

/** Spec 021, R7 (T030): a câmera abre, lê uma vez, para e explica quando não dá. */

type Camera = { getUserMedia: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> };

function camera(fail?: Error): Camera {
  const stop = vi.fn();
  const getUserMedia = vi.fn(async () => {
    if (fail) throw fail;
    return { getTracks: () => [{ stop }] };
  });
  Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia }, configurable: true });
  return { getUserMedia, stop };
}

/** Decodificador falso: nada nas `misses` primeiras leituras, depois `text`. */
function decoder(text: string, misses = 2) {
  let calls = 0;
  const decode = vi.fn(async () => (calls++ < misses ? null : text));
  return { decode, load: vi.fn(async () => decode) };
}

const wait = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

const setVisibility = (state: "hidden" | "visible") => {
  Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
};

beforeEach(() => {
  vi.useFakeTimers();
  // O jsdom não toca vídeo nem desenha no canvas: o quadro vem do decodificador falso.
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, "readyState", "get").mockReturnValue(4);
  vi.spyOn(HTMLVideoElement.prototype, "videoWidth", "get").mockReturnValue(1280);
  vi.spyOn(HTMLVideoElement.prototype, "videoHeight", "get").mockReturnValue(720);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage: vi.fn(),
    getImageData: vi.fn((_x: number, _y: number, width: number, height: number) => ({
      data: new Uint8ClampedArray(4),
      width,
      height,
    })),
  } as unknown as CanvasRenderingContext2D);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, "mediaDevices");
  Reflect.deleteProperty(document, "visibilityState");
});

const props = { label: "Câmera para ler a comanda", fallback: "Digite o número da comanda." };

describe("leitor de QR code (spec 021, R7)", () => {
  it("pede a câmera do lado pedido, sem áudio, e mostra o vídeo", async () => {
    const cam = camera();
    render(<QrReader {...props} facingMode="environment" onRead={vi.fn()} loadDecoder={decoder("x").load} />);
    await wait(0);
    expect(cam.getUserMedia).toHaveBeenCalledWith({
      video: { facingMode: { ideal: "environment" } },
      audio: false,
    });
    expect(screen.getByLabelText("Câmera para ler a comanda").tagName).toBe("VIDEO");
  });

  it("entrega o texto lido uma vez só, para a câmera e não lê mais", async () => {
    const cam = camera();
    const d = decoder("https://app/c/abc");
    const onRead = vi.fn();
    render(<QrReader {...props} facingMode="user" onRead={onRead} loadDecoder={d.load} />);
    await wait(1000);
    expect(onRead).toHaveBeenCalledTimes(1);
    expect(onRead).toHaveBeenCalledWith("https://app/c/abc");
    expect(cam.stop).toHaveBeenCalled();
    expect(d.decode).toHaveBeenCalledTimes(3);
    // O quadro vai reduzido para no máximo 640 de largura.
    expect(d.decode.mock.calls[0]).toEqual([expect.objectContaining({ width: 640, height: 360 })]);
  });

  it.each([
    [new DOMException("x", "NotAllowedError"), "Não foi possível usar a câmera: a permissão foi negada."],
    [new DOMException("x", "SecurityError"), "Não foi possível usar a câmera: a permissão foi negada."],
    [new DOMException("x", "NotFoundError"), "Não foi possível usar a câmera: o aparelho não tem câmera."],
    [
      Object.assign(new Error("x"), { name: "OverconstrainedError" }),
      "Não foi possível usar a câmera: o aparelho não tem câmera.",
    ],
    [
      new DOMException("x", "NotReadableError"),
      "Não foi possível usar a câmera: ela está em uso por outro aplicativo.",
    ],
    [new TypeError("x"), "Não foi possível usar a câmera."],
  ])("câmera que falha (%s): diz o porquê e a alternativa", async (fail, message) => {
    camera(fail);
    render(<QrReader {...props} facingMode="environment" onRead={vi.fn()} loadDecoder={decoder("x").load} />);
    await wait(0);
    expect(screen.getByRole("alert").textContent).toBe(`${message} Digite o número da comanda.`);
  });

  it("sem https o navegador não dá a câmera: diz isso", async () => {
    render(<QrReader {...props} facingMode="environment" onRead={vi.fn()} loadDecoder={decoder("x").load} />);
    await wait(0);
    expect(screen.getByRole("alert").textContent).toBe(
      "Não foi possível usar a câmera: o endereço precisa ser https. Digite o número da comanda.",
    );
  });

  it("no tablet, a mensagem é curta: sem o porquê", async () => {
    camera(new DOMException("x", "NotAllowedError"));
    render(
      <QrReader
        label="Câmera"
        fallback="Chame um garçom."
        brief
        facingMode="user"
        onRead={vi.fn()}
        loadDecoder={decoder("x").load}
      />,
    );
    await wait(0);
    expect(screen.getByRole("alert").textContent).toBe("Não foi possível usar a câmera. Chame um garçom.");
  });

  it("para a câmera ao sair da tela", async () => {
    const cam = camera();
    const { unmount } = render(
      <QrReader {...props} facingMode="environment" onRead={vi.fn()} loadDecoder={decoder("x", 99).load} />,
    );
    await wait(200);
    expect(cam.stop).not.toHaveBeenCalled();
    unmount();
    expect(cam.stop).toHaveBeenCalled();
  });

  it("aba escondida para a câmera; ao voltar, liga de novo e continua lendo", async () => {
    const cam = camera();
    const d = decoder("https://app/c/abc", 99);
    render(<QrReader {...props} facingMode="environment" onRead={vi.fn()} loadDecoder={d.load} />);
    await wait(200);
    setVisibility("hidden");
    expect(cam.stop).toHaveBeenCalledTimes(1);
    const calls = d.decode.mock.calls.length;
    await wait(1000);
    expect(d.decode.mock.calls.length).toBe(calls);
    setVisibility("visible");
    await wait(300);
    expect(cam.getUserMedia).toHaveBeenCalledTimes(2);
    expect(d.decode.mock.calls.length).toBeGreaterThan(calls);
  });

  it("espera o vídeo ter imagem antes de ler", async () => {
    camera();
    let ready = 0;
    vi.spyOn(HTMLMediaElement.prototype, "readyState", "get").mockImplementation(() => ready);
    const d = decoder("https://app/c/abc", 0);
    const onRead = vi.fn();
    render(<QrReader {...props} facingMode="environment" onRead={onRead} loadDecoder={d.load} />);
    await wait(500);
    expect(d.decode).not.toHaveBeenCalled();
    ready = 4;
    await wait(200);
    expect(onRead).toHaveBeenCalledWith("https://app/c/abc");
  });

  it("o navegador recusa tocar o vídeo: a leitura continua", async () => {
    camera();
    vi.spyOn(HTMLMediaElement.prototype, "play").mockRejectedValue(new DOMException("x", "AbortError"));
    const onRead = vi.fn();
    render(
      <QrReader {...props} facingMode="environment" onRead={onRead} loadDecoder={decoder("lido", 0).load} />,
    );
    await wait(100);
    expect(onRead).toHaveBeenCalledWith("lido");
  });

  it("saiu da tela enquanto a câmera ligava: a câmera que chega depois é desligada", async () => {
    const stop = vi.fn();
    let give: (s: unknown) => void = () => undefined;
    const getUserMedia = vi.fn(() => new Promise((resolve) => (give = resolve)));
    Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia }, configurable: true });
    const { unmount } = render(
      <QrReader {...props} facingMode="environment" onRead={vi.fn()} loadDecoder={decoder("x").load} />,
    );
    await wait(0);
    unmount();
    await act(async () => give({ getTracks: () => [{ stop }] }));
    expect(stop).toHaveBeenCalled();
  });

  it("saiu da tela no meio de uma leitura: não entrega nada", async () => {
    camera();
    let finish: (text: string | null) => void = () => undefined;
    const decode = vi.fn(() => new Promise<string | null>((resolve) => (finish = resolve)));
    const onRead = vi.fn();
    const { unmount } = render(
      <QrReader {...props} facingMode="environment" onRead={onRead} loadDecoder={async () => decode} />,
    );
    await wait(0);
    expect(decode).toHaveBeenCalledTimes(1);
    unmount();
    await act(async () => finish("https://app/c/abc"));
    expect(onRead).not.toHaveBeenCalled();
  });

  it("a aba volta com a câmera ligada: não liga outra; depois de ler, não liga mais", async () => {
    const cam = camera();
    const d = decoder("https://app/c/abc", 3);
    render(<QrReader {...props} facingMode="environment" onRead={vi.fn()} loadDecoder={d.load} />);
    await wait(100);
    setVisibility("visible");
    await wait(0);
    expect(cam.getUserMedia).toHaveBeenCalledTimes(1);
    await wait(1000);
    setVisibility("hidden");
    setVisibility("visible");
    await wait(300);
    expect(cam.getUserMedia).toHaveBeenCalledTimes(1);
  });
});

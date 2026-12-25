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

  // Validação da 021, achado 10: um erro do decodificador num quadro parava a leitura em silêncio.
  it("um quadro com erro do decodificador não para a leitura: o próximo quadro lê", async () => {
    const cam = camera();
    let calls = 0;
    const decode = vi.fn(async () => {
      if (calls++ === 0) throw new DOMException("x", "InvalidStateError");
      return "https://app/c/abc";
    });
    const onRead = vi.fn();
    render(<QrReader {...props} facingMode="environment" onRead={onRead} loadDecoder={async () => decode} />);
    await wait(500);
    expect(decode).toHaveBeenCalledTimes(2);
    expect(onRead).toHaveBeenCalledWith("https://app/c/abc");
    expect(cam.stop).toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("decodificador com erro em todos os quadros por 3 s: desliga a câmera e mostra a alternativa", async () => {
    const cam = camera();
    const decode = vi.fn(async (): Promise<string | null> => {
      throw new DOMException("x", "NotSupportedError");
    });
    render(
      <QrReader {...props} facingMode="environment" onRead={vi.fn()} loadDecoder={async () => decode} />,
    );
    await wait(2000);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(cam.stop).not.toHaveBeenCalled();
    await wait(1500);
    expect(screen.getByRole("alert").textContent).toBe(
      "Não foi possível usar a câmera. Digite o número da comanda.",
    );
    expect(cam.stop).toHaveBeenCalled();
    const tries = decode.mock.calls.length;
    setVisibility("hidden");
    setVisibility("visible");
    await wait(1000);
    expect(decode.mock.calls.length).toBe(tries);
    expect(cam.getUserMedia).toHaveBeenCalledTimes(1);
  });

  it("erro em quadros soltos, com leituras vazias no meio, não faz desistir", async () => {
    camera();
    let calls = 0;
    const decode = vi.fn(async () => {
      if (calls++ % 2 === 0) throw new DOMException("x", "InvalidStateError");
      return null;
    });
    render(
      <QrReader {...props} facingMode="environment" onRead={vi.fn()} loadDecoder={async () => decode} />,
    );
    await wait(6000);
    expect(decode.mock.calls.length).toBeGreaterThan(30);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByLabelText("Câmera para ler a comanda").tagName).toBe("VIDEO");
  });

  // Validação da 021 (B3.2): o decodificador pode ter um Web Worker, que precisa ser terminado.
  describe("fecha o decodificador quando a leitura acaba", () => {
    function closable(text: string | null, fail = false) {
      const close = vi.fn();
      const decode = Object.assign(
        vi.fn(async (): Promise<string | null> => {
          if (fail) throw new DOMException("x", "NotSupportedError");
          return text;
        }),
        { close },
      );
      return { decode, close, load: vi.fn(async () => decode) };
    }

    it("ao ler o QR code", async () => {
      camera();
      const d = closable("https://app/c/abc");
      render(<QrReader {...props} facingMode="environment" onRead={vi.fn()} loadDecoder={d.load} />);
      await wait(100);
      expect(d.close).toHaveBeenCalledTimes(1);
    });

    it("ao sair da tela, e não quando a aba só some", async () => {
      camera();
      const d = closable(null);
      const { unmount } = render(
        <QrReader {...props} facingMode="environment" onRead={vi.fn()} loadDecoder={d.load} />,
      );
      await wait(200);
      setVisibility("hidden");
      setVisibility("visible");
      await wait(200);
      expect(d.close).not.toHaveBeenCalled();
      expect(d.load).toHaveBeenCalledTimes(1);
      unmount();
      expect(d.close).toHaveBeenCalledTimes(1);
    });

    it("ao desistir depois de 3 s de erros", async () => {
      camera();
      const d = closable(null, true);
      render(<QrReader {...props} facingMode="environment" onRead={vi.fn()} loadDecoder={d.load} />);
      await wait(3500);
      expect(screen.getByRole("alert")).toBeTruthy();
      expect(d.close).toHaveBeenCalledTimes(1);
    });

    it("o decodificador que chega depois de sair da tela é fechado", async () => {
      camera();
      const d = closable(null);
      let give: (decoder: typeof d.decode) => void = () => undefined;
      const load = vi.fn(() => new Promise<typeof d.decode>((resolve) => (give = resolve)));
      const { unmount } = render(
        <QrReader {...props} facingMode="environment" onRead={vi.fn()} loadDecoder={load} />,
      );
      await wait(0);
      unmount();
      await act(async () => give(d.decode));
      expect(d.close).toHaveBeenCalledTimes(1);
      expect(d.decode).not.toHaveBeenCalled();
    });
  });
});

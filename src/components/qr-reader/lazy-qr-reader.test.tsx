// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { LazyQrReader } from "./lazy-qr-reader";

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(navigator, "mediaDevices");
});

describe("leitor carregado só quando a leitura abre (spec 021, R7)", () => {
  it("mostra 'Abrindo a câmera…' enquanto o leitor chega, e depois o vídeo", async () => {
    // A câmera nunca responde: aqui só importa o carregamento do componente.
    const getUserMedia = vi.fn(() => new Promise(() => undefined));
    Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia }, configurable: true });
    render(
      <LazyQrReader
        facingMode="environment"
        label="Câmera para ler a comanda"
        fallback="Digite o número da comanda."
        onRead={vi.fn()}
      />,
    );
    expect(screen.getByRole("status").textContent).toBe("Abrindo a câmera…");
    expect((await screen.findByLabelText("Câmera para ler a comanda")).tagName).toBe("VIDEO");
    expect(getUserMedia).toHaveBeenCalled();
  });
});

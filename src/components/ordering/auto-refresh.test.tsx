// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { AutoRefresh, OFFLINE_REFRESH_TEXT } from "./auto-refresh";

const refresh = vi.fn<() => Promise<void>>();
vi.mock("@/actions/refresh", () => ({ refreshScreenAction: () => refresh() }));

let visibility: DocumentVisibilityState = "visible";
let online = true;
const setVisibility = (v: DocumentVisibilityState) => {
  visibility = v;
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
};
const setOnline = (on: boolean) => {
  online = on;
  act(() => {
    window.dispatchEvent(new Event(on ? "online" : "offline"));
  });
};
/** Avança o relógio e deixa as respostas da atualização chegarem. */
const advance = async (ms: number) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

beforeEach(() => {
  vi.useFakeTimers();
  refresh.mockReset();
  refresh.mockResolvedValue(undefined);
  visibility = "visible";
  online = true;
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("atualização automática (research R4)", () => {
  it("atualiza a cada intervalo com a aba à vista", async () => {
    render(<AutoRefresh seconds={10} />);
    await advance(9_999);
    expect(refresh).not.toHaveBeenCalled();
    await advance(20_001);
    expect(refresh).toHaveBeenCalledTimes(3);
  });

  it("para com a aba escondida e atualiza na hora ao voltar", async () => {
    render(<AutoRefresh seconds={10} />);
    setVisibility("hidden");
    await advance(60_000);
    expect(refresh).not.toHaveBeenCalled();
    setVisibility("visible");
    expect(refresh).toHaveBeenCalledTimes(1);
    await advance(10_000);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("aberta em segundo plano, só começa quando a aba aparece", async () => {
    visibility = "hidden";
    render(<AutoRefresh seconds={5} />);
    await advance(30_000);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("sair da tela desliga o relógio", async () => {
    const { unmount } = render(<AutoRefresh seconds={5} />);
    unmount();
    await advance(30_000);
    setVisibility("visible");
    setOnline(true);
    expect(refresh).not.toHaveBeenCalled();
  });
});

/**
 * Internet ruim (validação de 2026-11-29, item 6): a atualização que falha não pode trocar a tela
 * pela página de erro do navegador (o carrinho do celular morava só nela). A tela fica como está,
 * avisa que está sem conexão e volta a atualizar sozinha.
 */
describe("atualização automática com a internet ruim", () => {
  it("a atualização que falha avisa e a próxima que dá certo tira o aviso", async () => {
    refresh.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    render(<AutoRefresh seconds={10} />);
    expect(screen.queryByRole("status")).toBeNull();
    await advance(10_000);
    expect(screen.getByRole("status").textContent).toBe(OFFLINE_REFRESH_TEXT);
    await advance(10_000);
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("sem rede, avisa na hora e nem tenta; a rede voltando atualiza na hora", async () => {
    render(<AutoRefresh seconds={10} />);
    setOnline(false);
    expect(screen.getByRole("status").textContent).toBe(OFFLINE_REFRESH_TEXT);
    await advance(60_000);
    expect(refresh).not.toHaveBeenCalled();
    setOnline(true);
    expect(refresh).toHaveBeenCalledTimes(1);
    await advance(0);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("não começa outra atualização enquanto a anterior não respondeu", async () => {
    let answer: () => void = () => {};
    refresh.mockImplementationOnce(() => new Promise<void>((r) => (answer = r)));
    render(<AutoRefresh seconds={5} />);
    await advance(30_000);
    expect(refresh).toHaveBeenCalledTimes(1);
    answer();
    await advance(5_000);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("a rede voltando com a aba escondida não atualiza", async () => {
    render(<AutoRefresh seconds={10} />);
    setVisibility("hidden");
    setOnline(false);
    setOnline(true);
    expect(refresh).not.toHaveBeenCalled();
  });
});

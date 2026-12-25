// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { AutoRefresh, OFFLINE_REFRESH_TEXT, REFRESH_STUCK_MS } from "./auto-refresh";
import { SCREEN_STALE_EVENT } from "./screen-stale-event";

const refresh = vi.fn<() => Promise<void>>();
vi.mock("@/actions/refresh", () => ({ refreshScreenAction: () => refresh() }));
const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));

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
  replace.mockReset();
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

/**
 * Spec 020, US4: com `stamp`, a tela pergunta primeiro "mudou algo?" (uma consulta, poucos bytes) e
 * só busca a página inteira quando o carimbo muda, ou a cada 60 s.
 */
describe("atualização automática que pergunta antes (spec 020, US4)", () => {
  let stamp: string;
  let answer: () => Promise<Response>;
  const fetchMock = vi.fn((url: string) => {
    void url;
    return answer();
  });
  const respond = (body: unknown, status = 200) =>
    Promise.resolve(new Response(JSON.stringify(body), { status }));

  beforeEach(() => {
    stamp = "a";
    answer = () => respond({ stamp });
    fetchMock.mockClear();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("pergunta o carimbo da tela a cada intervalo e só busca a tela quando ele muda", async () => {
    render(<AutoRefresh seconds={5} stamp="cozinha" />);
    await advance(5_000);
    expect(fetchMock).toHaveBeenLastCalledWith("/api/tela/carimbo?tela=cozinha", { cache: "no-store" });
    // A primeira pergunta não tem com o que comparar: busca a tela.
    expect(refresh).toHaveBeenCalledTimes(1);
    await advance(20_000);
    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(refresh).toHaveBeenCalledTimes(1);
    stamp = "b";
    await advance(5_000);
    expect(refresh).toHaveBeenCalledTimes(2);
    await advance(5_000);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("sem mudança, ainda busca a tela inteira a cada 60 s", async () => {
    render(<AutoRefresh seconds={5} stamp="garcom" />);
    await advance(5_000);
    expect(refresh).toHaveBeenCalledTimes(1);
    await advance(55_000);
    expect(refresh).toHaveBeenCalledTimes(1);
    await advance(5_000);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  /**
   * Validação de 2026-12-06 (A3.4): medido parado, o Caixa buscava a tela inteira a cada 70 s e a
   * Cozinha a cada 60 a 65 s. A conta começava quando a resposta chegava, e o tique de 60 s via
   * 59,x s e passava a vez. Aqui a pergunta e a atualização demoram como num servidor de verdade.
   */
  const fullRefreshTimes = async (seconds: number, screenName: "caixa" | "cozinha") => {
    const at: number[] = [];
    const start = Date.now();
    answer = () =>
      new Promise<Response>((r) => setTimeout(() => r(new Response(JSON.stringify({ stamp }))), 40));
    refresh.mockImplementation(() => {
      at.push(Date.now() - start);
      return new Promise<void>((r) => setTimeout(r, 800));
    });
    render(<AutoRefresh seconds={seconds} stamp={screenName} />);
    await advance(191_000);
    return at.map((ms) => Math.floor(ms / 1000));
  };

  it("sem mudança, o Caixa (a cada 10 s) busca a tela inteira a cada 60 s, mesmo com resposta demorada", async () => {
    expect(await fullRefreshTimes(10, "caixa")).toEqual([10, 70, 130, 190]);
  });

  it("sem mudança, a Cozinha (a cada 5 s) busca a tela inteira a cada 60 s, mesmo com resposta demorada", async () => {
    expect(await fullRefreshTimes(5, "cozinha")).toEqual([5, 65, 125, 185]);
  });

  it("a conta pergunta pelo id dela", async () => {
    render(<AutoRefresh seconds={10} stamp="conta" stampId="0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b" />);
    await advance(10_000);
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/tela/carimbo?tela=conta&id=0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b",
      { cache: "no-store" },
    );
  });

  it("sem carimbo na resposta (sessão vencida, sem permissão), busca a tela inteira, que decide", async () => {
    answer = () => respond({ error: "UNAUTHENTICATED" }, 401);
    render(<AutoRefresh seconds={5} stamp="caixa" />);
    await advance(10_000);
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("resposta que não é JSON (página de erro de um proxy) busca a tela inteira", async () => {
    answer = () => Promise.resolve(new Response("<html>erro</html>", { status: 200 }));
    render(<AutoRefresh seconds={5} stamp="cozinha" />);
    await advance(10_000);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("a pergunta que falha avisa sem conexão e não busca a tela; a próxima que responde tira o aviso", async () => {
    answer = () => Promise.reject(new TypeError("Failed to fetch"));
    render(<AutoRefresh seconds={5} stamp="cozinha" />);
    await advance(5_000);
    expect(screen.getByRole("status").textContent).toBe(OFFLINE_REFRESH_TEXT);
    expect(refresh).not.toHaveBeenCalled();
    answer = () => respond({ stamp });
    await advance(5_000);
    expect(screen.queryByRole("status")).toBeNull();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("sem rede, nem pergunta; a rede voltando pergunta na hora", async () => {
    render(<AutoRefresh seconds={5} stamp="lancar" />);
    setOnline(false);
    await advance(30_000);
    expect(fetchMock).not.toHaveBeenCalled();
    setOnline(true);
    await advance(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("não faz outra pergunta enquanto a anterior não respondeu", async () => {
    let release: () => void = () => {};
    answer = () =>
      new Promise<Response>((r) => {
        release = () => r(new Response(JSON.stringify({ stamp }), { status: 200 }));
      });
    render(<AutoRefresh seconds={5} stamp="cozinha" />);
    await advance(30_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    release();
    await advance(5_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

/**
 * Validação do PR #62 (A4.1.2): uma ação sem resposta segura a fila de ações do Next, e a
 * atualização (que também é uma Server Action) fica atrás dela para sempre. A tela confere a rede
 * por fora da fila e, com resposta, recarrega pela navegação, que passa na frente da ação presa.
 * Sem resposta, não navega: a navegação que falha vira a página de erro do navegador.
 */
describe("tela que ficou sem resposta (validação do PR #62, A4.1.2)", () => {
  const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ stamp: "a" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    window.history.replaceState(null, "", "/pedidos/cozinha?x=1");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const stale = () =>
    act(() => {
      window.dispatchEvent(new Event(SCREEN_STALE_EVENT));
    });

  it("o toque sem resposta pede atualização: confere a rede por fora da fila e recarrega a tela pela navegação", async () => {
    render(<AutoRefresh seconds={5} stamp="cozinha" />);
    stale();
    await advance(0);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/tela/carimbo?tela=cozinha",
      expect.objectContaining({ cache: "no-store", signal: expect.any(AbortSignal) }),
    );
    expect(replace).toHaveBeenCalledWith("/pedidos/cozinha?x=1", { scroll: false });
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("a atualização presa há mais de 15 s também é destravada, e a seguinte volta a rodar", async () => {
    expect(REFRESH_STUCK_MS).toBe(15_000);
    refresh.mockImplementationOnce(() => new Promise<void>(() => {}));
    render(<AutoRefresh seconds={5} />);
    await advance(5_000);
    expect(refresh).toHaveBeenCalledTimes(1);
    await advance(REFRESH_STUCK_MS);
    expect(replace).not.toHaveBeenCalled();
    await advance(5_000);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/tela/carimbo",
      expect.objectContaining({ cache: "no-store", signal: expect.any(AbortSignal) }),
    );
    expect(replace).toHaveBeenCalledTimes(1);
    await advance(5_000);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("sem resposta na conferência, avisa sem conexão e não navega", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    render(<AutoRefresh seconds={5} stamp="garcom" />);
    stale();
    await advance(0);
    expect(replace).not.toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toBe(OFFLINE_REFRESH_TEXT);
  });

  it("sem rede, nem confere: avisa sem conexão", async () => {
    render(<AutoRefresh seconds={5} stamp="cozinha" />);
    setOnline(false);
    stale();
    await advance(0);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });

  it("a conta confere pelo id dela; com a aba escondida, o pedido de atualização espera", async () => {
    render(<AutoRefresh seconds={10} stamp="conta" stampId="0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b" />);
    setVisibility("hidden");
    stale();
    await advance(0);
    expect(fetchMock).not.toHaveBeenCalled();
    setVisibility("visible");
    await advance(0);
    stale();
    await advance(0);
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/tela/carimbo?tela=conta&id=0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it("dois pedidos seguidos fazem uma conferência só", async () => {
    let release: () => void = () => {};
    fetchMock.mockImplementation(
      () => new Promise<Response>((r) => (release = () => r(new Response("{}", { status: 404 })))),
    );
    render(<AutoRefresh seconds={60} />);
    stale();
    stale();
    await advance(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    release();
    await advance(0);
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it("saindo da tela durante a conferência, não navega nem avisa", async () => {
    const answers: ((ok: boolean) => void)[] = [];
    fetchMock.mockImplementation(
      () =>
        new Promise<Response>((resolve, reject) =>
          answers.push((ok) => (ok ? resolve(new Response("{}")) : reject(new TypeError("Failed to fetch")))),
        ),
    );
    const first = render(<AutoRefresh seconds={60} />);
    stale();
    await advance(0);
    first.unmount();
    answers[0]!(true);
    await advance(0);
    const second = render(<AutoRefresh seconds={60} />);
    stale();
    await advance(0);
    second.unmount();
    answers[1]!(false);
    await advance(0);
    expect(replace).not.toHaveBeenCalled();
  });

  it("a atualização dada por presa que responde depois não mexe no aviso nem na vez da próxima", async () => {
    let finish: (ok: boolean) => void = () => {};
    refresh.mockImplementationOnce(
      () =>
        new Promise<void>((resolve, reject) => {
          finish = (ok) => (ok ? resolve() : reject(new TypeError("Failed to fetch")));
        }),
    );
    let finish2: (ok: boolean) => void = () => {};
    refresh.mockImplementationOnce(
      () =>
        new Promise<void>((resolve, reject) => {
          finish2 = (ok) => (ok ? resolve() : reject(new TypeError("Failed to fetch")));
        }),
    );
    render(<AutoRefresh seconds={5} />);
    await advance(5_000);
    stale();
    await advance(0);
    expect(replace).toHaveBeenCalledTimes(1);
    finish(false);
    await advance(0);
    expect(screen.queryByRole("status")).toBeNull();
    await advance(5_000);
    expect(refresh).toHaveBeenCalledTimes(2);
    stale();
    await advance(0);
    expect(replace).toHaveBeenCalledTimes(2);
    finish2(true);
    await advance(5_000);
    expect(refresh).toHaveBeenCalledTimes(3);
  });
});

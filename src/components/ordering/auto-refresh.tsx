"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { refreshScreenAction } from "@/actions/refresh";
import type { StampedScreen } from "@/application/screen-stamp";
import { SCREEN_STALE_EVENT } from "./screen-stale-event";

export const OFFLINE_REFRESH_TEXT =
  "Sem conexão. Esta tela não está atualizando; ela volta sozinha com a internet.";

/**
 * Sem mudança no carimbo, a tela ainda se atualiza inteira a cada minuto (spec 020, FR-006), contado
 * do começo de um tique ao começo do outro.
 */
export const FULL_REFRESH_MS = 60_000;

/**
 * Atualização que passa disso sem resposta está presa (validação do PR #62, A4.1.2): a Server Action
 * ficou atrás de outra sem resposta na fila de ações do Next, ou ela mesma não respondeu.
 */
export const REFRESH_STUCK_MS = 15_000;

/** Quanto a conferência da rede espera antes de dar a tela por sem conexão. */
const PROBE_TIMEOUT_MS = 5_000;

/** O carimbo da tela, ou `undefined` quando a resposta não traz um (a tela se atualiza inteira). */
async function readStamp(screen: StampedScreen, id: string | undefined): Promise<string | undefined> {
  const query = new URLSearchParams({ tela: screen, ...(id ? { id } : {}) });
  const res = await fetch(`/api/tela/carimbo?${query}`, { cache: "no-store" });
  if (!res.ok) return undefined;
  const body = (await res.json().catch(() => null)) as { stamp?: unknown } | null;
  return typeof body?.stamp === "string" ? body.stamp : undefined;
}

/**
 * Atualiza a página a cada `seconds` (research R4). Para com a aba escondida e atualiza ao voltar.
 *
 * Com `stamp` (spec 020, US4), pergunta antes "mudou algo?": uma consulta e poucos bytes. Busca a
 * tela inteira só quando o carimbo muda, quando a resposta não traz carimbo (a página decide: entrar
 * de novo, sem acesso) ou a cada `FULL_REFRESH_MS`.
 *
 * Com a internet ruim (validação de 2026-11-29, item 6): a tela nunca vira a página de erro do
 * navegador. Sem rede, nem tenta e avisa; a atualização (ou a pergunta) que falha também avisa; a
 * rede voltando atualiza na hora. Uma por vez: a que ficou sem resposta não empilha outras.
 *
 * Fila presa (validação do PR #62, A4.1.2): uma Server Action sem resposta segura todas as outras,
 * inclusive a atualização. Quando um toque fica sem resposta (`SCREEN_STALE_EVENT`) ou a atualização
 * passa de `REFRESH_STUCK_MS`, a tela confere a rede por fora da fila (um `fetch` simples) e, com
 * resposta, recarrega pela navegação do Next (`router.replace` do próprio endereço), que passa na
 * frente da ação presa e a descarta. Sem resposta, não navega (a navegação que falha vira a página de
 * erro do navegador): avisa sem conexão e tenta de novo no próximo tique.
 */
export function AutoRefresh({
  seconds,
  stamp,
  stampId,
}: {
  seconds: number;
  stamp?: StampedScreen;
  /** A conta, na tela da conta. */
  stampId?: string;
}) {
  const [offline, setOffline] = useState(false);
  // Em ref: o efeito (o relógio) não pode recomeçar a cada renderização por causa do roteador.
  const router = useRouter();
  const routerRef = useRef(router);
  useEffect(() => {
    routerRef.current = router;
  }, [router]);
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    let busy = false;
    // Desde quando a Server Action da atualização espera resposta (0: não está esperando). A pergunta
    // do carimbo é um fetch simples, fora da fila de ações: não conta.
    let actionSince = 0;
    let recovering = false;
    // Cada atualização tem um número: a que foi dada por presa não mexe em nada quando responde.
    let run = 0;
    let live = true;
    let lastStamp: string | undefined;
    // Quando começou o tique da última atualização inteira. A conta é de tique a tique, não da
    // resposta: contada da resposta, o tique de 60 s via 59,x s e passava a vez (Caixa a cada 70 s,
    // Cozinha a cada 65 s, validação de 2026-12-06, A3.4). Meio intervalo de folga absorve o atraso
    // do relógio do navegador; o tique mais perto dos 60 s é o que busca a tela.
    let refreshedAt = -Infinity;
    const fullDue = FULL_REFRESH_MS - (seconds * 1000) / 2;
    const update = async () => {
      const tickAt = Date.now();
      let current: string | undefined;
      if (stamp) {
        current = await readStamp(stamp, stampId);
        const fresh = tickAt - refreshedAt < fullDue;
        if (current !== undefined && current === lastStamp && fresh) return;
      }
      actionSince = Date.now();
      await refreshScreenAction();
      lastStamp = current;
      refreshedAt = tickAt;
    };
    const recover = async () => {
      if (!navigator.onLine) return setOffline(true);
      if (recovering) return;
      recovering = true;
      try {
        const query = stamp
          ? `?${new URLSearchParams({ tela: stamp, ...(stampId ? { id: stampId } : {}) })}`
          : "";
        await fetch(`/api/tela/carimbo${query}`, {
          cache: "no-store",
          signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
        });
        if (!live) return;
        run++;
        busy = false;
        actionSince = 0;
        lastStamp = undefined;
        refreshedAt = Date.now();
        setOffline(false);
        routerRef.current.replace(`${window.location.pathname}${window.location.search}`, { scroll: false });
      } catch {
        if (live) setOffline(true);
      } finally {
        recovering = false;
      }
    };
    const tick = () => {
      if (!navigator.onLine) return setOffline(true);
      if (busy) {
        if (actionSince && Date.now() - actionSince > REFRESH_STUCK_MS) void recover();
        return;
      }
      busy = true;
      actionSince = 0;
      const mine = ++run;
      update()
        .then(
          () => live && mine === run && setOffline(false),
          () => live && mine === run && setOffline(true),
        )
        .finally(() => {
          if (mine === run) busy = false;
        });
    };
    const onStale = () => {
      if (visible()) void recover();
    };
    const start = () => {
      clearInterval(timer);
      timer = setInterval(tick, seconds * 1000);
    };
    const visible = () => document.visibilityState === "visible";
    const onVisibility = () => {
      if (visible()) {
        tick();
        start();
      } else clearInterval(timer);
    };
    const onOffline = () => setOffline(true);
    const onOnline = () => {
      if (visible()) tick();
    };
    if (visible()) start();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    window.addEventListener(SCREEN_STALE_EVENT, onStale);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
      window.removeEventListener(SCREEN_STALE_EVENT, onStale);
    };
  }, [seconds, stamp, stampId]);
  if (!offline) return null;
  return (
    <p
      role="status"
      className="fixed inset-x-0 top-0 z-[45] bg-warning-soft px-4 py-2 text-center text-sm font-semibold text-warning-soft-foreground shadow-md"
    >
      {OFFLINE_REFRESH_TEXT}
    </p>
  );
}

"use client";

import { useEffect, useState } from "react";
import { refreshScreenAction } from "@/actions/refresh";
import type { StampedScreen } from "@/application/screen-stamp";

export const OFFLINE_REFRESH_TEXT =
  "Sem conexão. Esta tela não está atualizando; ela volta sozinha com a internet.";

/** Sem mudança no carimbo, a tela ainda se atualiza inteira a cada minuto (spec 020, FR-006). */
export const FULL_REFRESH_MS = 60_000;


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
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    let busy = false;
    let live = true;
    let lastStamp: string | undefined;
    let refreshedAt = -Infinity;
    const update = async () => {
      let current: string | undefined;
      if (stamp) {
        current = await readStamp(stamp, stampId);
        const fresh = Date.now() - refreshedAt < FULL_REFRESH_MS;
        if (current !== undefined && current === lastStamp && fresh) return;
      }
      await refreshScreenAction();
      lastStamp = current;
      refreshedAt = Date.now();
    };
    const tick = () => {
      if (!navigator.onLine) return setOffline(true);
      if (busy) return;
      busy = true;
      update()
        .then(
          () => live && setOffline(false),
          () => live && setOffline(true),
        )
        .finally(() => {
          busy = false;
        });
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
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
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

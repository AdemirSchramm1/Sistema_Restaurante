"use client";

import { useEffect, useState } from "react";
import { refreshScreenAction } from "@/actions/refresh";

export const OFFLINE_REFRESH_TEXT =
  "Sem conexão. Esta tela não está atualizando; ela volta sozinha com a internet.";

/**
 * Atualiza a página a cada `seconds` (research R4). Para com a aba escondida e atualiza ao voltar.
 *
 * Com a internet ruim (validação de 2026-11-29, item 6): a tela nunca vira a página de erro do
 * navegador. Sem rede, nem tenta e avisa; a atualização que falha também avisa; a rede voltando
 * atualiza na hora. Uma atualização por vez: a que ficou sem resposta não empilha outras.
 */
export function AutoRefresh({ seconds }: { seconds: number }) {
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    let busy = false;
    let live = true;
    const tick = () => {
      if (!navigator.onLine) return setOffline(true);
      if (busy) return;
      busy = true;
      refreshScreenAction()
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
  }, [seconds]);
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

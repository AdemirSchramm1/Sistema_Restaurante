"use client";

import { useEffect, useState } from "react";
import { OFFLINE_NAVIGATION_EVENT } from "@/components/ui/offline-navigation";

export const OFFLINE_NAVIGATION_TEXT =
  "Sem conexão. A tela não foi trocada; tente de novo quando a internet voltar.";

/** Quanto o aviso fica na tela depois do último clique recusado. */
const VISIBLE_MS = 8_000;

/**
 * Resposta ao clique num link recusado sem internet (`Link`): a tela não mudou e o aviso diz por
 * quê. Embaixo, para não cobrir o aviso "Sem conexão" da atualização automática, que fica no topo.
 * Some com a internet de volta ou alguns segundos depois do último clique.
 */
export function OfflineNavigationNotice() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const hide = () => {
      clearTimeout(timer);
      setShown(false);
    };
    const show = () => {
      clearTimeout(timer);
      setShown(true);
      timer = setTimeout(hide, VISIBLE_MS);
    };
    window.addEventListener(OFFLINE_NAVIGATION_EVENT, show);
    window.addEventListener("online", hide);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(OFFLINE_NAVIGATION_EVENT, show);
      window.removeEventListener("online", hide);
    };
  }, []);
  if (!shown) return null;
  return (
    <p
      role="status"
      className="no-print fixed inset-x-4 bottom-4 z-[46] mx-auto max-w-md rounded-lg bg-warning-soft px-4 py-3 text-center text-sm font-semibold text-warning-soft-foreground shadow-lg"
    >
      {OFFLINE_NAVIGATION_TEXT}
    </p>
  );
}

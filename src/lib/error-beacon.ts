/**
 * Ouvinte de erros do navegador (spec 027, US2, R4). Fica no JS de toda tela, então é mínimo: manda
 * para a nossa rota `/api/erros`, que limpa e repassa ao Sentry. O navegador nunca fala com o Sentry.
 * Sem `error.tsx` no app, erro de renderização do React chega aqui como `error` da janela.
 */
export function installErrorBeacon(win: Window): () => void {
  const seen = new Set<string>();
  const send = (e: unknown, fallback: string, file = "") => {
    const err = e instanceof Error ? e : null;
    const message = (err ? err.message : e == null ? fallback : String(e)).slice(0, 2000);
    // Com digest o erro veio do servidor, que já avisou; os outros são de extensões ou de outra origem.
    if (
      (err && "digest" in err) ||
      !message ||
      message === "Script error." ||
      /^(chrome|moz|safari(-web)?)-extension:/.test(file) ||
      seen.has(message) ||
      seen.size >= 5
    )
      return;
    seen.add(message);
    const body = JSON.stringify({
      name: err?.name ?? "Error",
      message,
      stack: err?.stack?.slice(0, 5000) ?? null,
      path: win.location.pathname,
    });
    try {
      if (!win.navigator.sendBeacon?.("/api/erros", body))
        fetch("/api/erros", { method: "POST", body, keepalive: true }).catch(() => {});
    } catch {}
  };
  const onError = (ev: ErrorEvent) => send(ev.error, ev.message, ev.filename);
  const onRejection = (ev: PromiseRejectionEvent) => send(ev.reason, "Promessa rejeitada");
  win.addEventListener("error", onError);
  win.addEventListener("unhandledrejection", onRejection);
  return () => {
    win.removeEventListener("error", onError);
    win.removeEventListener("unhandledrejection", onRejection);
  };
}

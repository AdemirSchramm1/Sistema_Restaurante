"use client";

import { useState } from "react";
import type { ActionState } from "@/actions/_session";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

type State = { kind: "idle" } | { kind: "sending" } | { kind: "sent" } | { kind: "failed"; message: string };

/**
 * Gera o erro de teste do monitoramento (spec 027, US5). A ação lança o erro de propósito, no
 * servidor; aqui a promessa rejeitada é o sinal de que o erro foi gerado, e a tela não quebra.
 */
export function TestErrorButton({ action }: { action: () => Promise<ActionState<never>> }) {
  const [state, setState] = useState<State>({ kind: "idle" });
  async function run() {
    setState({ kind: "sending" });
    try {
      const r = await action();
      setState(r && !r.ok ? { kind: "failed", message: r.error.message } : { kind: "sent" });
    } catch {
      setState({ kind: "sent" });
    }
  }
  return (
    <div className="grid gap-3">
      <div>
        <Button type="button" size="lg" variant="outline" disabled={state.kind === "sending"} onClick={run}>
          {state.kind === "sending" ? "Gerando…" : "Gerar erro de teste"}
        </Button>
      </div>
      {state.kind === "sent" && (
        <Alert tone="success">Erro de teste gerado. O e-mail do Sentry chega em alguns minutos.</Alert>
      )}
      {state.kind === "failed" && <Alert>{state.message}</Alert>}
    </div>
  );
}

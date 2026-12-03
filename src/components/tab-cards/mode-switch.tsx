"use client";

import { useId, useState } from "react";
import type { ActionState } from "@/actions/_session";
import { ActionForm } from "@/components/forms/action-form";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { TAB_MODE_LABELS, type TabMode } from "@/domain/ordering/tab-mode";

type Action = (prev: ActionState, form: FormData) => Promise<ActionState>;

/** O que cada modo faz, em uma frase (spec 021, US1). */
const WHAT: Record<TabMode, string> = {
  TABLE: "Uma conta por mesa: o cliente pede pelo QR code da mesa e a mesa paga junta.",
  CARD: "Uma conta por pessoa, na comanda que ela recebe na entrada: garçom, tablet e celular lançam na comanda, e o caixa recebe pela comanda.",
};

/** O que o cliente vê depois da troca (US1-4). */
const AFTER: Record<TabMode, string> = {
  CARD: 'O QR code das mesas passa a mostrar "Use o QR code da sua comanda para pedir." Quem está com o cardápio aberto no celular precisa ler o QR code de novo. Os tablets continuam ligados.',
  TABLE:
    'O QR code das comandas passa a mostrar "O restaurante não usa comandas agora. Chame um garçom." Quem está com o cardápio aberto no celular precisa ler o QR code de novo. Os tablets continuam ligados.',
};

/**
 * Modo de conta do restaurante (spec 021, US1), só para o gerente: o modo de agora e a troca, com
 * confirmação. A recusa (conta aberta) aparece no lugar, e o modo continua o mesmo.
 */
export function ModeSwitch({ mode, version, action }: { mode: TabMode; version: number; action: Action }) {
  const [confirming, setConfirming] = useState(false);
  const titleId = useId();
  const next: TabMode = mode === "TABLE" ? "CARD" : "TABLE";
  return (
    <Card role="region" aria-labelledby={titleId} className="grid gap-3">
      <CardTitle id={titleId}>Modo de conta</CardTitle>
      <p className="font-medium">{`Modo de agora: ${TAB_MODE_LABELS[mode]}`}</p>
      <p className="text-sm text-muted-foreground">{WHAT[mode]}</p>
      {confirming ? (
        <div className="grid gap-2 rounded-md border border-border p-3 text-sm">
          <p className="font-medium">{`Trocar para ${TAB_MODE_LABELS[next]}? ${WHAT[next]}`}</p>
          <p>{AFTER[next]}</p>
          <ActionForm
            action={action}
            hidden={{ mode: next, version }}
            submitLabel={`Sim, trocar para ${TAB_MODE_LABELS[next]}`}
            variant="default"
            size="lg"
          >
            <Button type="button" size="lg" variant="ghost" onClick={() => setConfirming(false)}>
              Cancelar
            </Button>
          </ActionForm>
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="justify-self-start"
          onClick={() => setConfirming(true)}
        >
          {`Trocar para ${TAB_MODE_LABELS[next]}`}
        </Button>
      )}
    </Card>
  );
}

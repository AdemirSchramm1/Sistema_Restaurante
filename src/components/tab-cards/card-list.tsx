"use client";

import { useState } from "react";
import type { ActionState } from "@/actions/_session";
import { ActionForm } from "@/components/forms/action-form";
import { Button } from "@/components/ui/button";
import { TextLink } from "@/components/ui/text-link";
import { brl } from "@/components/ordering/format";
import { d } from "@/domain/shared/decimal";

type Action = (prev: ActionState, form: FormData) => Promise<ActionState>;

/** Comanda como a lista recebe: o total da conta aberta em texto decimal, ou nulo quando livre. */
export type CardRowView = {
  id: string;
  number: number;
  label: string;
  active: boolean;
  version: number;
  total: string | null;
};

/** A situação em texto, não só cor (US2-7): "Livre", "Em uso · R$ 64,90", "Inativa". */
function statusText(c: CardRowView): string {
  const money = c.total === null ? null : brl(d(c.total));
  if (c.active) return money ? `Em uso · ${money}` : "Livre";
  return money ? `Inativa · em uso · ${money}` : "Inativa";
}

function Confirm({
  text,
  action,
  hidden,
  submitLabel,
  destructive,
  onCancel,
}: {
  text: string;
  action: Action;
  hidden: Record<string, string | number>;
  submitLabel: string;
  destructive?: boolean;
  onCancel: () => void;
}) {
  return (
    <div className="grid gap-2 rounded-md border border-border p-3 text-sm">
      <p>{text}</p>
      <ActionForm
        action={action}
        hidden={hidden}
        submitLabel={submitLabel}
        variant={destructive ? "destructive" : "default"}
        size="lg"
      >
        <Button type="button" size="lg" variant="ghost" onClick={onCancel}>
          Cancelar
        </Button>
      </ActionForm>
    </div>
  );
}

function CardRow({
  card,
  rotateAction,
  activeAction,
}: {
  card: CardRowView;
  rotateAction: Action;
  activeAction: Action;
}) {
  const [asking, setAsking] = useState<"rotate" | "active" | null>(null);
  const meta = { id: card.id, version: card.version };
  const close = () => setAsking(null);
  return (
    <li aria-label={card.label} className="grid gap-2 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="grid">
          <strong className="tabular-nums">{card.label}</strong>
          <span className="text-sm text-muted-foreground">{statusText(card)}</span>
        </span>
        {asking === null && (
          <span className="flex flex-wrap items-center gap-2">
            {card.active && (
              <TextLink
                href={`/pedidos/comandas/imprimir?de=${card.number}&ate=${card.number}`}
                aria-label={`Imprimir o cartão da ${card.label}`}
                className="inline-flex min-h-11 items-center px-1 text-sm"
              >
                Imprimir
              </TextLink>
            )}
            {card.active && (
              <Button type="button" size="lg" variant="outline" onClick={() => setAsking("rotate")}>
                Trocar QR code
              </Button>
            )}
            <Button type="button" size="lg" variant="ghost" onClick={() => setAsking("active")}>
              {card.active ? "Inativar" : "Reativar"}
            </Button>
          </span>
        )}
      </div>
      {asking === "rotate" && (
        <Confirm
          text="O cartão impresso desta comanda vai parar de funcionar."
          action={rotateAction}
          hidden={meta}
          submitLabel="Sim, trocar o QR code"
          destructive
          onCancel={close}
        />
      )}
      {asking === "active" &&
        (card.active ? (
          <Confirm
            text={`A ${card.label} para de aceitar pedidos.${card.total === null ? "" : " A conta aberta dela continua no Caixa."}`}
            action={activeAction}
            hidden={{ ...meta, active: "false" }}
            submitLabel="Sim, inativar"
            destructive
            onCancel={close}
          />
        ) : (
          <Confirm
            text={`A ${card.label} volta a aceitar pedidos.`}
            action={activeAction}
            hidden={{ ...meta, active: "true" }}
            submitLabel="Sim, reativar"
            onCancel={close}
          />
        ))}
    </li>
  );
}

/**
 * Comandas do restaurante (spec 021, US2): situação de cada uma, Imprimir, Trocar QR code e
 * Inativar/Reativar, com confirmação. A linha volta fechada quando a comanda muda (versão nova).
 */
export function CardList({
  cards,
  rotateAction,
  activeAction,
}: {
  cards: CardRowView[];
  rotateAction: Action;
  activeAction: Action;
}) {
  return (
    <ul className="divide-y divide-border">
      {cards.map((c) => (
        <CardRow
          key={`${c.id}:${c.version}`}
          card={c}
          rotateAction={rotateAction}
          activeAction={activeAction}
        />
      ))}
    </ul>
  );
}

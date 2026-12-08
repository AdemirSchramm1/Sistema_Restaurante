"use client";

import { useState } from "react";
import type { ActionState } from "@/actions/_session";
import { ActionForm } from "@/components/forms/action-form";
import { Clock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import {
  CANCEL_NOTE_MAX,
  CANCEL_REASONS,
  CANCEL_REASON_LABELS,
  ORDER_STATUS_LABELS,
  leftTheShelf,
  type OrderSource,
  type OrderStatus,
} from "@/domain/ordering/order";
import { orderPlace } from "@/domain/ordering/order-origin";
import { cn } from "@/lib/utils";
import { KitchenNote, LineChanges } from "./line-changes";
import { StepError, StepForm, StrayStepErrors, useOptimisticSteps } from "./optimistic-step";

type Action = (prev: ActionState, form: FormData) => Promise<ActionState>;

export type KitchenOrderView = {
  id: string;
  number: number;
  /** Sem mesa no pedido do celular no modo Comanda (spec 021, FR-006). */
  tableName: string | null;
  /** Número da comanda do pedido (spec 021). */
  cardNumber?: number | null;
  submittedAt: string;
  status: OrderStatus;
  late: boolean;
  version: number;
  /** "João" ou "QR code" (spec 015, FR-017). */
  placedBy?: string;
  /** O pedido do tablet mostra "Mesa 12 · tablet" (spec 016, FR-008). */
  source?: OrderSource;
  lines: { quantity: number; productName: string; changes: string[]; kitchenNote?: string | null }[];
};

type StageTone = "info" | "warning" | "success";

/** Colunas na ordem do preparo, com as cores de status do manual OrderMenu (spec 022). */
const COLUMNS: { status: OrderStatus; title: string; tone: StageTone }[] = [
  { status: "RECEIVED", title: "Recebidos", tone: "info" },
  { status: "PREPARING", title: "Em preparo", tone: "warning" },
  { status: "READY", title: "Prontos", tone: "success" },
];

const STAGE: Record<StageTone, { dot: string; card: string }> = {
  info: { dot: "bg-info", card: "border-l-info" },
  warning: { dot: "bg-warning-strong", card: "border-l-warning-strong" },
  success: { dot: "bg-success", card: "border-l-success" },
};

const minutesAgo = (from: string, now: string) =>
  Math.max(0, Math.floor((Date.parse(now) - Date.parse(from)) / 60_000));

function CancelForm({
  order,
  cancel,
  onClose,
}: {
  order: KitchenOrderView;
  cancel: Action;
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  return (
    <ActionForm
      action={cancel}
      hidden={{ id: order.id, version: order.version }}
      submitLabel="Confirmar cancelamento"
      variant="destructive"
      size="lg"
      className="grid gap-2 rounded-md border border-border p-2"
      aria-label={`Cancelar pedido ${order.number}`}
    >
      <label className="grid gap-1 text-sm">
        <span>Motivo</span>
        <Select size="lg" name="reason" value={reason} onChange={(e) => setReason(e.target.value)} required>
          <option value="">Escolha</option>
          {CANCEL_REASONS.map((r) => (
            <option key={r} value={r}>
              {CANCEL_REASON_LABELS[r]}
            </option>
          ))}
        </Select>
      </label>
      {reason === "OTHER" && (
        <label className="grid gap-1 text-sm">
          <span>Qual o motivo?</span>
          <Input size="lg" name="note" maxLength={CANCEL_NOTE_MAX} required />
        </label>
      )}
      {leftTheShelf(order.status) && (
        <fieldset className="grid gap-1 text-sm">
          <legend className="mb-1">Os ingredientes já foram usados?</legend>
          <label className="flex min-h-11 items-center gap-2">
            <input
              type="radio"
              className="accent-primary"
              name="ingredientsUsed"
              value="true"
              defaultChecked
            />
            Sim, vão para a perda
          </label>
          <label className="flex min-h-11 items-center gap-2">
            <input type="radio" className="accent-primary" name="ingredientsUsed" value="false" />
            Não, voltam para o estoque
          </label>
        </fieldset>
      )}
      <Button type="button" size="lg" variant="ghost" onClick={onClose}>
        Voltar
      </Button>
    </ActionForm>
  );
}

/**
 * Quadro da cozinha (spec 009 US4): colunas por situação, mais antigo primeiro, "Novo" para o que
 * chegou depois de a tela abrir e "Atrasado" em texto.
 */
export function KitchenBoard({
  orders,
  serverNow,
  advance,
  cancel,
}: {
  orders: KitchenOrderView[];
  serverNow: string;
  advance: Action;
  cancel: Action;
}) {
  // O que já estava na tela quando ela abriu; o resto chegou depois e é "Novo".
  const [seen] = useState(() => new Set(orders.map((o) => o.id)));
  const [cancelling, setCancelling] = useState<string | null>(null);
  // Spec 020, US1: o cartão muda de coluna no toque; recusado, volta com o aviso.
  const { shown, errors, send, stray, dismiss } = useOptimisticSteps(orders, (o, to) => ({
    ...o,
    status: to as OrderStatus,
  }));

  return (
    <div className="grid gap-4">
      <StrayStepErrors items={stray} dismiss={dismiss} />
      <div className="grid items-start gap-4 md:grid-cols-3">
        {COLUMNS.map((col) => {
          const list = shown.filter((o) => o.status === col.status);
          return (
            <section
              key={col.status}
              data-stage={col.tone}
              className="grid content-start gap-3 rounded-2xl bg-muted/60 p-3"
              aria-label={col.title}
            >
              <h2 className="flex items-center gap-2 px-1 text-base font-semibold">
                <span aria-hidden="true" className={cn("size-2.5 rounded-full", STAGE[col.tone].dot)} />
                {col.title}{" "}
                <span className="font-normal tabular-nums text-muted-foreground">({list.length})</span>
              </h2>
              {list.map((o) => {
                const fresh = !seen.has(o.id);
                const place = orderPlace({
                  tableName: o.tableName,
                  source: o.source ?? "QR",
                  cardNumber: o.cardNumber ?? null,
                });
                return (
                  <article
                    key={o.id}
                    aria-label={`Pedido ${o.number}, ${place}`}
                    className={cn(
                      "grid gap-3 rounded-xl border border-l-4 border-border bg-card p-4 shadow-xs",
                      STAGE[col.tone].card,
                      o.late ? "ring-2 ring-destructive" : fresh && "ring-2 ring-primary",
                    )}
                  >
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <strong className="font-display text-2xl font-semibold leading-none">{place}</strong>
                      {o.placedBy && <span className="text-sm font-medium">{o.placedBy}</span>}
                      <span className="text-sm text-muted-foreground">Pedido {o.number}</span>
                      <span className="inline-flex items-center gap-1 text-sm text-muted-foreground">
                        <Clock aria-hidden="true" className="size-3.5" />
                        há {minutesAgo(o.submittedAt, serverNow)} min
                      </span>
                      {fresh && <Badge tone="primary">Novo</Badge>}
                      {o.late && <Badge tone="danger">Atrasado</Badge>}
                    </div>
                    <ul className="grid gap-1.5 text-base">
                      {o.lines.map((l, i) => (
                        <li key={i}>
                          <span className="font-medium">
                            {l.quantity} × {l.productName}
                          </span>
                          <LineChanges changes={l.changes} />
                          <KitchenNote note={l.kitchenNote} />
                        </li>
                      ))}
                    </ul>
                    <p className="sr-only">Situação: {ORDER_STATUS_LABELS[o.status]}</p>
                    <div className="flex flex-wrap items-center gap-2">
                      {o.status === "RECEIVED" && (
                        <StepForm
                          action={send(advance, o.id, o.number, o.version, "PREPARING")}
                          hidden={{ id: o.id, version: o.version, to: "PREPARING" }}
                          submitLabel="Começar preparo"
                          variant="default"
                          size="lg"
                          aria-label={`Começar preparo do pedido ${o.number}`}
                        />
                      )}
                      {o.status === "PREPARING" && (
                        <StepForm
                          action={send(advance, o.id, o.number, o.version, "READY")}
                          hidden={{ id: o.id, version: o.version, to: "READY" }}
                          disabled={o.stepPending}
                          submitLabel="Pronto"
                          variant="success"
                          size="lg"
                          aria-label={`Pronto: pedido ${o.number}`}
                        />
                      )}
                      {o.status === "READY" && (
                        <span className="text-sm font-medium text-success-soft-foreground">
                          Esperando o garçom
                        </span>
                      )}
                      {cancelling !== o.id && (
                        <Button
                          type="button"
                          size="lg"
                          variant="ghost"
                          aria-label={`Cancelar pedido ${o.number}`}
                          onClick={() => setCancelling(o.id)}
                        >
                          Cancelar
                        </Button>
                      )}
                    </div>
                    <StepError error={errors[o.id]} />
                    {cancelling === o.id && (
                      <CancelForm order={o} cancel={cancel} onClose={() => setCancelling(null)} />
                    )}
                  </article>
                );
              })}
            </section>
          );
        })}
      </div>
    </div>
  );
}

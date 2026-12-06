"use client";

import { useOptimistic, useState } from "react";
import type { ActionState } from "@/actions/_session";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";

type Action = (prev: ActionState, form: FormData) => Promise<ActionState>;

/**
 * Passo de operação com resposta otimista (spec 020, US1): o pedido muda de lugar no toque, antes de
 * o servidor responder. Ao fim da ação a lista volta a ser a do servidor (que já vem atualizada pela
 * própria ação); se o servidor recusou, o pedido volta para onde estava e o aviso fica no cartão.
 * `apply` diz como o pedido fica depois do passo; `null` tira o pedido da lista. O pedido que mudou
 * fica com `stepPending` até o servidor responder: o próximo botão dele espera (mandaria a versão
 * antiga).
 */
/** A ação não respondeu com um estado (sem internet, conexão caída, erro no servidor). */
export const STEP_FAILED_TEXT = "Sem resposta do servidor: o pedido não mudou. Toque de novo.";

type StepFailure = { number: number; message: string };

export function useOptimisticSteps<T extends { id: string; number: number }>(
  items: T[],
  apply: (item: T, to: string) => T | null,
) {
  const [shown, step] = useOptimistic<(T & { stepPending?: boolean })[], { id: string; to: string }>(
    items,
    (list, s) =>
      list.flatMap((i) => {
        if (i.id !== s.id) return [i];
        const next = apply(i, s.to);
        return next ? [{ ...next, stepPending: true }] : [];
      }),
  );
  const [errors, setErrors] = useState<Record<string, StepFailure>>({});

  /**
   * Ação do `<form>`: o React roda numa transição, onde a mudança otimista vale até o fim. A ação
   * que lança (sem internet) ou volta sem estado (erro no servidor) também é recusa: o pedido volta
   * e o aviso diz que nada mudou (validação da 020, A4.1).
   */
  const send = (action: Action, id: string, number: number, to: string) => async (data: FormData) => {
    step({ id, to });
    setErrors(({ [id]: _old, ...rest }) => rest);
    let r: ActionState | undefined;
    try {
      r = await action(null, data);
    } catch {
      r = undefined;
    }
    if (!r) setErrors((e) => ({ ...e, [id]: { number, message: STEP_FAILED_TEXT } }));
    else if (!r.ok) setErrors((e) => ({ ...e, [id]: { number, message: r.error.message } }));
  };

  /** Avisos de pedidos que já não estão na tela (cancelados em outra tela): ficam fora do cartão. */
  const stray = Object.entries(errors)
    .filter(([id]) => !shown.some((o) => o.id === id))
    .map(([id, e]) => ({ id, ...e }));
  const dismiss = (id: string) => setErrors(({ [id]: _old, ...rest }) => rest);

  return { shown, errors, send, stray, dismiss };
}

/** Formulário de um botão para um passo otimista, com os campos escondidos que a ação lê. */
export function StepForm({
  action,
  hidden,
  submitLabel,
  variant,
  size,
  className,
  disabled,
  "aria-label": ariaLabel,
}: {
  action: (data: FormData) => Promise<void>;
  hidden: Record<string, string | number>;
  submitLabel: string;
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
  className?: string;
  disabled?: boolean;
  "aria-label"?: string;
}) {
  return (
    <form action={action} className={className} aria-label={ariaLabel}>
      {Object.entries(hidden).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <Button type="submit" size={size} variant={variant} disabled={disabled}>
        {submitLabel}
      </Button>
    </form>
  );
}

/** Aviso do servidor no cartão que voltou. */
export function StepError({ error }: { error?: StepFailure }) {
  return error ? <Alert>{error.message}</Alert> : null;
}

/** Avisos de pedidos que saíram da tela depois da recusa, com o número e um "OK" para fechar. */
export function StrayStepErrors({
  items,
  dismiss,
}: {
  items: { id: string; number: number; message: string }[];
  dismiss: (id: string) => void;
}) {
  if (!items.length) return null;
  return (
    <div className="grid gap-2">
      {items.map((e) => (
        <Alert key={e.id} className="flex flex-wrap items-center justify-between gap-2">
          <span>
            Pedido {e.number}: {e.message}
          </span>
          <Button type="button" size="sm" variant="outline" onClick={() => dismiss(e.id)}>
            OK
          </Button>
        </Alert>
      ))}
    </div>
  );
}

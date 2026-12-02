"use client";

import { useOptimistic, useState } from "react";
import type { ActionError, ActionState } from "@/actions/_session";
import { Button, type ButtonProps } from "@/components/ui/button";
import { FormError } from "@/components/forms/form-error";

type Action = (prev: ActionState, form: FormData) => Promise<ActionState>;

/**
 * Passo de operação com resposta otimista (spec 020, US1): o pedido muda de lugar no toque, antes de
 * o servidor responder. Ao fim da ação a lista volta a ser a do servidor (que já vem atualizada pela
 * própria ação); se o servidor recusou, o pedido volta para onde estava e o aviso fica no cartão.
 * `apply` diz como o pedido fica depois do passo; `null` tira o pedido da lista. O pedido que mudou
 * fica com `stepPending` até o servidor responder: o próximo botão dele espera (mandaria a versão
 * antiga).
 */
export function useOptimisticSteps<T extends { id: string }>(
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
  const [errors, setErrors] = useState<Record<string, ActionError>>({});

  /** Ação do `<form>`: o React roda numa transição, onde a mudança otimista vale até o fim. */
  const send = (action: Action, id: string, to: string) => async (data: FormData) => {
    step({ id, to });
    setErrors(({ [id]: _old, ...rest }) => rest);
    const r = await action(null, data);
    if (r && !r.ok) setErrors((e) => ({ ...e, [id]: r.error }));
  };

  return { shown, errors, send };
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
export function StepError({ error }: { error?: ActionError }) {
  return error ? <FormError error={error} /> : null;
}

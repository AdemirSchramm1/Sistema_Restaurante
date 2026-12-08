"use client";

import { startTransition, useOptimistic, useState } from "react";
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

/**
 * Quanto o toque espera o servidor (validação do PR #62, A4.1.2). Sem limite, a ação que não recebe
 * resposta nenhuma deixava o cartão preso na coluna nova e segurava a fila de ações do Next.
 */
export const STEP_TIMEOUT_MS = 15_000;

/** Sem resposta no limite: a ação pode ter chegado ao servidor, então o aviso não diz que nada mudou. */
export const STEP_TIMEOUT_TEXT =
  "Sem resposta do servidor. O pedido pode ter mudado: a tela vai se atualizar. Confira antes de tocar de novo.";

/** Pedido de atualização da tela, ouvido pela `AutoRefresh` (o toque sem resposta prendeu a fila). */
export const SCREEN_STALE_EVENT = "ordermenu:tela-desatualizada";

/**
 * `version`: o aviso "o pedido não mudou" só vale enquanto o pedido continua nessa versão; quando a
 * tela mostra o pedido mudado em outra tela, ele sai.
 */
type StepFailure = { number: number; message: string; version?: number };

type Outcome = { state: ActionState } | { failed: true } | { timedOut: true };

/** A resposta da ação, a falha dela (lançou ou voltou sem estado) ou o fim do limite de tempo. */
function settle(answer: Promise<ActionState>): Promise<Outcome> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<Outcome>((r) => {
    timer = setTimeout(() => r({ timedOut: true }), STEP_TIMEOUT_MS);
  });
  const outcome = answer.then(
    (state): Outcome => (state ? { state } : { failed: true }),
    (): Outcome => ({ failed: true }),
  );
  return Promise.race([outcome, timeout]).finally(() => clearTimeout(timer));
}

export function useOptimisticSteps<T extends { id: string; number: number; version: number }>(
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
  const [failures, setFailures] = useState<Record<string, StepFailure>>({});
  // Pedidos com toque esperando o servidor: o aviso da tentativa anterior some na hora (não vai junto
  // para a outra coluna, nem para o topo quando o pedido saiu da lista).
  const [sending, markSending] = useOptimistic<string[], string>([], (ids, id) => [...ids, id]);

  /**
   * Ação do `<form>`: o React roda numa transição, onde a mudança otimista vale até o fim. A ação
   * que lança (sem internet) ou volta sem estado (erro no servidor) também é recusa: o pedido volta
   * e o aviso diz que nada mudou (validação da 020, A4.1). Sem resposta em `STEP_TIMEOUT_MS`, o
   * pedido volta, o aviso diz que ele pode ter mudado e a tela pede atualização; a resposta que
   * chega depois é ignorada (validação do PR #62). O aviso entra na mesma transição, para aparecer
   * uma vez só, já no cartão que voltou (antes ele nascia no lugar otimista e era criado de novo).
   */
  const send =
    (action: Action, id: string, number: number, version: number, to: string) => async (data: FormData) => {
      step({ id, to });
      markSending(id);
      setFailures(({ [id]: _old, ...rest }) => rest);
      const outcome = await settle(action(null, data));
      let failure: StepFailure | null = null;
      if ("timedOut" in outcome) failure = { number, message: STEP_TIMEOUT_TEXT };
      else if ("failed" in outcome) failure = { number, message: STEP_FAILED_TEXT, version };
      else if (outcome.state && !outcome.state.ok) failure = { number, message: outcome.state.error.message };
      if (failure) {
        const f = failure;
        startTransition(() => setFailures((e) => ({ ...e, [id]: f })));
      }
      if ("timedOut" in outcome) window.dispatchEvent(new Event(SCREEN_STALE_EVENT));
    };

  // O aviso preso a uma versão sai quando o pedido aparece em outra versão (mudou em outra tela).
  const current = new Map(shown.map((o) => [o.id, o]));
  const errors: Record<string, StepFailure> = {};
  for (const [id, f] of Object.entries(failures)) {
    if (sending.includes(id)) continue;
    const o = current.get(id);
    if (!o || f.version === undefined || f.version === o.version) errors[id] = f;
  }

  /** Avisos de pedidos que já não estão na tela (cancelados em outra tela): ficam fora do cartão. */
  const stray = Object.entries(errors)
    .filter(([id]) => !current.has(id))
    .map(([id, e]) => ({ id, ...e }));
  const dismiss = (id: string) => setFailures(({ [id]: _old, ...rest }) => rest);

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

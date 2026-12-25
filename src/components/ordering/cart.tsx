"use client";

import { startTransition, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ActionResult } from "@/actions/_session";
import type { SubmitOrderResult } from "@/application/ordering/submit-order";
import { MAX_LINE_QUANTITY } from "@/domain/ordering/order-lines";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  applyPriceChanges,
  cartTotal,
  lineChanges,
  lineTotal,
  removeUnavailable,
  setQuantity,
  toOrderLines,
  type CartLine,
  type PriceChanges,
  type Unavailable,
} from "./cart-state";
import { brl } from "./format";
import { LineChanges } from "./line-changes";
import { CARD_STEP_SECONDS } from "./card-step-seconds";
import { TabletCardStep } from "./lazy-tablet-card-step";

export type SubmitInput = {
  clientRequestId: string;
  lines: ReturnType<typeof toOrderLines>;
  /** O código da comanda lido pela câmera do tablet (spec 021, US5). */
  cardCode?: string;
};
export type SubmitFn = (input: SubmitInput) => Promise<ActionResult<SubmitOrderResult>>;

/** "Enviar para a Comanda 045?": a comanda lida pelo tablet no modo Comanda (spec 021, US5-3). */
export type PeekCardFn = (input: { code: string }) => Promise<ActionResult<{ label: string }>>;

const newId = () => crypto.randomUUID();

/** A resposta do envio não voltou: o pedido pode ter chegado (validação de 2026-11-29, item 6). */
export const UNCERTAIN_ORDER_TEXT =
  "Não deu para saber se o pedido chegou. Confira a internet e toque em Confirmar de novo: ele não é enviado duas vezes.";

/**
 * Carrinho com resumo de confirmação (spec 009, US2). O `clientRequestId` nasce ao abrir o resumo e
 * vale para toda nova tentativa: toque duplo ou queda de rede não criam pedido em dobro.
 *
 * Sem resposta do envio (a rede caiu no meio), o carrinho trava até o servidor responder: o mesmo
 * envio com outro conteúdo traria de volta o pedido que já chegou, e o que o cliente pôs depois
 * sumiria sem aviso. `onLockChange` avisa o cardápio para não deixar pôr mais nada.
 */
export function Cart({
  lines,
  onChange,
  submit,
  onSent,
  highlight = null,
  onClose,
  titleRef,
  onLockChange,
  card,
}: {
  lines: CartLine[];
  onChange: (lines: CartLine[]) => void;
  /** `null` na pré-visualização da equipe (spec 013, US5): o carrinho aparece, mas não envia. */
  submit: SubmitFn | null;
  onSent?: (sent: SubmitOrderResult) => void;
  /** Linha que acabou de mudar (spec 016, US3-3). */
  highlight?: string | null;
  /** Aberto por cima do cardápio na tela estreita (spec 016, US3-2). */
  onClose?: () => void;
  titleRef?: React.Ref<HTMLHeadingElement>;
  onLockChange?: (locked: boolean) => void;
  /**
   * Tablet no modo Comanda (spec 021, US5): cada envio lê a comanda pela câmera e pergunta "Enviar
   * para a Comanda 045?". O mesmo envio sem resposta continua na mesma comanda.
   */
  card?: { peek: PeekCardFn };
}) {
  const [confirming, setConfirming] = useState(false);
  // A conferência é modal: a página atrás fica inerte (sem foco, sem toque, fora da leitura de tela).
  useEffect(() => {
    const page = document.querySelector("main");
    if (!confirming || !page) return;
    page.setAttribute("inert", "");
    return () => page.removeAttribute("inert");
  }, [confirming]);
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<string[]>([]);
  const [sent, setSent] = useState<SubmitOrderResult | null>(null);
  const requestId = useRef<string | null>(null);
  /** A comanda lida neste envio; só na memória da tela. */
  const [chosen, setChosen] = useState<{ code: string; label: string } | null>(null);
  const [locked, setLockedState] = useState(false);
  const setLocked = (next: boolean) => {
    setLockedState(next);
    if (next !== locked) onLockChange?.(next);
  };
  const total = cartTotal(lines);

  // Tablet no modo Comanda: com o primeiro item no carrinho, a leitura da comanda começa a baixar.
  const filled = lines.length > 0;
  const cardMode = card !== undefined;
  useEffect(() => {
    if (cardMode && filled) void TabletCardStep.preload();
  }, [cardMode, filled]);

  const open = () => {
    requestId.current ??= newId();
    const show = () => {
      // Um envio novo lê a comanda de novo; o envio sem resposta continua na comanda dele.
      if (!locked) {
        setMessages([]);
        setChosen(null);
      }
      setSent(null);
      setConfirming(true);
    };
    // No modo Comanda, numa transição: se a leitura ainda não chegou, o carrinho fica como está até ela.
    if (card) startTransition(show);
    else show();
  };

  // 60 s na pergunta sem tocar em nada: volta ao carrinho, e o próximo envio lê a comanda de novo.
  const asking = confirming && chosen !== null && !sending && !locked;
  const question = !card
    ? "Confira o pedido"
    : chosen
      ? `Enviar para a ${chosen.label}?`
      : "Leia a sua comanda";
  useEffect(() => {
    if (!asking) return;
    const timer = setTimeout(() => setConfirming(false), CARD_STEP_SECONDS * 1000);
    return () => clearTimeout(timer);
  }, [asking]);

  const confirm = async () => {
    requestId.current ??= newId();
    setSending(true);
    setMessages([]);
    try {
      const r = await submit!({
        clientRequestId: requestId.current,
        lines: toOrderLines(lines),
        ...(chosen && { cardCode: chosen.code }),
      });
      setLocked(false);
      if (r.ok) {
        setSent(r.data);
        setConfirming(false);
        requestId.current = null;
        onChange([]);
        onSent?.(r.data);
        return;
      }
      const details = (r.error.details ?? {}) as PriceChanges & Unavailable;
      if (r.error.code === "PRICE_CHANGED") {
        const next = applyPriceChanges(lines, details);
        onChange(next.lines);
        setMessages(next.messages.length ? next.messages : [r.error.message]);
      } else if (r.error.code === "PRODUCT_UNAVAILABLE" || r.error.code === "OPTION_UNAVAILABLE") {
        const next = removeUnavailable(lines, r.error.code, details);
        onChange(next.lines);
        setMessages(next.messages.length ? next.messages : [r.error.message]);
        if (!next.lines.length) setConfirming(false);
      } else setMessages([r.error.message]);
    } catch {
      setLocked(true);
      setMessages([UNCERTAIN_ORDER_TEXT]);
    } finally {
      setSending(false);
    }
  };

  return (
    <section
      className="flex max-h-full min-h-0 flex-col gap-3 rounded-xl border border-border bg-card p-4 shadow-sm"
      aria-label="Seu pedido"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 ref={titleRef} tabIndex={-1} className="font-display text-xl font-semibold outline-none">
          Seu pedido
        </h2>
        {onClose && (
          <Button type="button" variant="ghost" className="h-11 lg:hidden" onClick={onClose}>
            Voltar ao cardápio
          </Button>
        )}
      </div>
      {sent && (
        <Alert tone="success">
          <p className="font-semibold">Pedido enviado para a cozinha</p>
          <p>
            Pedido nº {sent.number} · {brl(sent.total)}
          </p>
        </Alert>
      )}
      {lines.length === 0 ? (
        <p className="text-sm text-muted-foreground">Escolha os pratos e eles aparecem aqui.</p>
      ) : (
        <ul className="grid min-h-0 grid-cols-1 content-start gap-2 overflow-y-auto overscroll-contain">
          {lines.map((l) => (
            <li
              key={l.key}
              data-highlight={l.key === highlight ? "" : undefined}
              className="grid grid-cols-1 gap-1 rounded-md border-b border-border px-1 pb-2 transition-colors duration-300 motion-reduce:transition-none data-[highlight]:bg-accent"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{l.name}</span>
                <span>{brl(lineTotal(l))}</span>
              </div>
              <LineChanges changes={lineChanges(l)} />
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 min-w-11"
                  aria-label={`Menos um ${l.name}`}
                  disabled={locked}
                  onClick={() => onChange(setQuantity(lines, l.key, l.quantity - 1))}
                >
                  −
                </Button>
                <output aria-label={`Quantidade de ${l.name}`} className="w-6 text-center">
                  {l.quantity}
                </output>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 min-w-11"
                  aria-label={`Mais um ${l.name}`}
                  disabled={locked || l.quantity >= MAX_LINE_QUANTITY}
                  onClick={() => onChange(setQuantity(lines, l.key, l.quantity + 1))}
                >
                  +
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="ml-auto h-11"
                  aria-label={`Tirar ${l.name} do pedido`}
                  disabled={locked}
                  onClick={() => onChange(setQuantity(lines, l.key, 0))}
                >
                  Tirar
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <div data-cart-foot className="grid shrink-0 grid-cols-1 gap-3">
        <p className="flex flex-wrap justify-between gap-x-3 text-lg font-semibold">
          <span>Total</span>
          <span data-testid="cart-total">{brl(total)}</span>
        </p>
        {!confirming && messages.length > 0 && (
          <Alert tone="warning" role="alert">
            {messages.map((m) => (
              <p key={m}>{m}</p>
            ))}
          </Alert>
        )}
        {submit && (
          <Button
            type="button"
            size="xl"
            className="h-auto min-h-12 whitespace-normal py-2"
            disabled={lines.length === 0}
            onClick={open}
          >
            Enviar pedido
          </Button>
        )}
      </div>

      {confirming &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={question}
            className="fixed inset-0 z-50 grid place-items-end bg-overlay sm:place-items-center"
          >
            <div className="grid max-h-[90vh] w-full grid-cols-1 max-w-md gap-3 overflow-y-auto rounded-t-xl bg-background p-4 sm:rounded-xl">
              {card && !chosen ? (
                <TabletCardStep
                  check={card.peek}
                  onRead={(code, d) => setChosen({ code, label: d.label })}
                  onCancel={() => setConfirming(false)}
                />
              ) : (
                <>
                  <h2 className="text-lg font-semibold">{question}</h2>
                  <ul className="grid grid-cols-1 gap-2 text-sm">
                    {lines.map((l) => (
                      <li key={l.key}>
                        <div className="flex flex-wrap justify-between gap-x-2">
                          <span>
                            {l.quantity} × {l.name}
                          </span>
                          <span>{brl(lineTotal(l))}</span>
                        </div>
                        <LineChanges changes={lineChanges(l)} />
                      </li>
                    ))}
                  </ul>
                  <p className="flex flex-wrap justify-between gap-x-3 font-semibold">
                    <span>Total</span>
                    <span>{brl(total)}</span>
                  </p>
                  {messages.length > 0 && (
                    <Alert tone="warning" role="alert">
                      {messages.map((m) => (
                        <p key={m}>{m}</p>
                      ))}
                    </Alert>
                  )}
                  <Button
                    type="button"
                    size="xl"
                    className="h-auto min-h-12 whitespace-normal py-2"
                    disabled={sending}
                    onClick={confirm}
                  >
                    Confirmar
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-11"
                    disabled={sending}
                    onClick={() => setConfirming(false)}
                  >
                    {chosen ? "Cancelar" : "Voltar"}
                  </Button>
                </>
              )}
            </div>
          </div>,
          document.body,
        )}
    </section>
  );
}

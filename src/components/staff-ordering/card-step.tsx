"use client";

import { useEffect, useRef, useState } from "react";
import type { ActionState } from "@/actions/_session";
import type { CardPeek, StaffCardView } from "@/application/ordering/staff-orders";
import { cardCodeFromScan, parseCardNumber, type CardInput } from "@/domain/ordering/tab-card";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { brl } from "@/components/ordering/format";
import { LazyQrReader } from "@/components/qr-reader/lazy-qr-reader";
import { messageFor } from "@/components/forms/error-messages";

/** A comanda escolhida para o envio e a conta aberta dela quando foi lida (aviso de conta fechada). */
export type CardChoice = { number: number; label: string; tabId: string | null };
export type PeekFn = (input: unknown) => Promise<ActionState<CardPeek>>;

const NUMBER_TEXT = "Digite o número da comanda, de 1 a 9999.";
const NO_ANSWER_TEXT = "Sem resposta do servidor. Tente de novo.";

/**
 * A comanda do envio do garçom (spec 021, US3-2 e US3-5): a câmera traseira lê o cartão; ou o número
 * digitado; ou uma das comandas abertas que já pediram nesta mesa. Comanda recusada diz o porquê e a
 * etapa continua; o carrinho não muda.
 */
export function CardStep({
  table,
  cards,
  peek,
  onChoose,
  onCancel,
}: {
  /** Nome da mesa. */
  table: string;
  cards: StaffCardView[];
  peek: PeekFn;
  onChoose: (card: CardChoice) => void;
  onCancel: () => void;
}) {
  // A câmera para depois de cada leitura; "Ler de novo" liga outra.
  const [camera, setCamera] = useState(true);
  const [typed, setTyped] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    ref.current?.focus();
  }, []);

  const check = async (input: CardInput) => {
    setBusy(true);
    setMessage(null);
    const r = await peek(input).catch(() => null);
    setBusy(false);
    if (r?.ok) onChoose(r.data);
    else setMessage(r ? r.error.message : NO_ANSWER_TEXT);
  };

  const onRead = (text: string) => {
    setCamera(false);
    const code = cardCodeFromScan(text);
    if (code.ok) void check({ code: code.value });
    else setMessage(messageFor(code.error));
  };

  const submitNumber = (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const number = parseCardNumber(typed);
    if (number === null) setMessage(NUMBER_TEXT);
    else void check({ number });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Leia a comanda do cliente"
      className="fixed inset-0 z-50 grid place-items-end bg-overlay sm:place-items-center"
    >
      <div
        ref={ref}
        tabIndex={-1}
        className="grid max-h-[90vh] w-full max-w-md grid-cols-1 gap-3 overflow-y-auto rounded-t-xl bg-background p-4 outline-none sm:rounded-xl"
      >
        <div>
          <h2 className="font-display text-2xl font-semibold">Leia a comanda do cliente</h2>
          <p className="text-sm text-muted-foreground">Mesa {table}</p>
        </div>
        {camera ? (
          <LazyQrReader
            facingMode="environment"
            label="Câmera para ler a comanda"
            fallback="Digite o número da comanda."
            onRead={onRead}
          />
        ) : (
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => {
              setMessage(null);
              setCamera(true);
            }}
          >
            Ler de novo
          </Button>
        )}
        {message && <Alert>{message}</Alert>}
        <form onSubmit={submitNumber} className="grid grid-cols-[1fr_auto] items-end gap-2">
          <label className="grid gap-1 text-sm font-medium">
            Número da comanda
            <Input
              size="lg"
              inputMode="numeric"
              autoComplete="off"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
            />
          </label>
          <Button type="submit" size="lg" disabled={busy}>
            Usar o número
          </Button>
        </form>
        {cards.length > 0 && (
          <section className="grid gap-2">
            <h3 className="font-semibold">Comandas abertas nesta mesa</h3>
            <ul aria-label="Comandas abertas nesta mesa" className="grid gap-2">
              {cards.map((c) => (
                <li key={c.tabId}>
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    className="h-auto min-h-11 w-full justify-start whitespace-normal"
                    onClick={() => onChoose({ number: c.number, label: c.label, tabId: c.tabId })}
                  >
                    {`${c.label} · ${brl(c.total)}`}
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        )}
        <Button type="button" variant="ghost" size="lg" onClick={onCancel}>
          Voltar ao carrinho
        </Button>
      </div>
    </div>
  );
}

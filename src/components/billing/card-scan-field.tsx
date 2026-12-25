"use client";

import { useId, useRef, useState } from "react";
import { Camera } from "lucide-react";
import type { ActionState } from "@/actions/_session";
import { cardCodeFromScan, parseCardNumber, readCardInput, type CardInput } from "@/domain/ordering/tab-card";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LazyQrReader } from "@/components/qr-reader/lazy-qr-reader";
import { CARD_READING_MESSAGES } from "@/components/forms/messages/card-reading";
import { useCardScanner } from "./card-scanner";

/** A ação do servidor: achou a conta, vai para ela (não volta); senão, o porquê. */
export type OpenCardFn = (input: CardInput) => Promise<ActionState>;

const NUMBER_TEXT = CARD_READING_MESSAGES.INVALID_CARD_NUMBER;
const NOT_A_CARD_TEXT = CARD_READING_MESSAGES.NOT_A_CARD;
const NO_ANSWER_TEXT = "Sem resposta do servidor. Tente de novo.";

/**
 * "Ler comanda" no Caixa (spec 021, US4-1 e US4-5): o campo fica com o foco para o leitor USB, que
 * digita o endereço do QR code e o Enter; também o número digitado e a câmera. Depois de cada leitura
 * o campo fica limpo para o próximo cartão. O número digitado também filtra a lista (`onSearch`).
 * Com o foco fora do campo (o caixa clicou em outro lugar), a leitura do leitor vale do mesmo jeito
 * (`useCardScanner`) e o foco volta ao campo.
 */
export function CardScanField({
  open,
  onSearch,
  now,
}: {
  open: OpenCardFn;
  onSearch?: (number: number | null) => void;
  /** Relógio das teclas do leitor; os testes trocam. */
  now?: () => number;
}) {
  const [text, setText] = useState("");
  const [camera, setCamera] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const hint = useId();

  const type = (value: string) => {
    setText(value);
    onSearch?.(parseCardNumber(value));
  };

  const check = async (card: CardInput) => {
    setBusy(true);
    setMessage(null);
    const r = await open(card).catch(() => null);
    setBusy(false);
    if (!r) setMessage(NO_ANSWER_TEXT);
    else if (!r.ok) setMessage(r.error.message);
    input.current?.focus();
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const raw = text;
    if (!raw.trim()) return;
    type("");
    const card = readCardInput(raw);
    if (card.ok) void check(card.value);
    else setMessage(/^\s*\d+\s*$/.test(raw) ? NUMBER_TEXT : NOT_A_CARD_TEXT);
  };

  useCardScanner(
    (card) => {
      if (!busy) void check(card);
    },
    { now, skip: input },
  );

  const onRead = (scanned: string) => {
    setCamera(false);
    input.current?.focus();
    const code = cardCodeFromScan(scanned);
    if (code.ok) void check({ code: code.value });
    else setMessage(NOT_A_CARD_TEXT);
  };

  return (
    <div className="grid gap-2 rounded-xl border border-border bg-card p-4 shadow-xs">
      <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
        <label className="grid min-w-48 flex-1 gap-1 text-sm font-medium">
          Ler comanda
          <Input
            ref={input}
            size="lg"
            inputMode="numeric"
            autoComplete="off"
            autoFocus
            aria-describedby={hint}
            value={text}
            onChange={(e) => type(e.target.value)}
          />
        </label>
        <Button type="submit" size="lg" disabled={busy}>
          Abrir
        </Button>
        <Button
          type="button"
          variant="outline"
          size="lg"
          aria-pressed={camera}
          onClick={() => setCamera((on) => !on)}
        >
          <Camera aria-hidden="true" />
          Câmera
        </Button>
      </form>
      <p id={hint} className="text-sm text-muted-foreground">
        Passe a comanda no leitor, use a câmera ou digite o número.
      </p>
      {camera && (
        <LazyQrReader
          facingMode="environment"
          label="Câmera para ler a comanda"
          fallback="Digite o número da comanda."
          onRead={onRead}
        />
      )}
      {message && <Alert>{message}</Alert>}
    </div>
  );
}

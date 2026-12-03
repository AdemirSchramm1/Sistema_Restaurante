"use client";

import { useEffect, useRef, useState } from "react";
import type { ActionResult } from "@/actions/_session";
import { cardCodeFromScan } from "@/domain/ordering/tab-card";
import { messageFor } from "@/components/forms/error-messages";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { LazyQrReader } from "@/components/qr-reader/lazy-qr-reader";

/** Sem leitura por este tempo, a etapa fecha e volta para onde estava (spec 021, US5-4). */
export const CARD_STEP_SECONDS = 60;

const NO_ANSWER_TEXT = "Sem resposta do restaurante. Tente de novo.";

/**
 * A comanda pela câmera frontal do tablet (spec 021, US5-2 e US5-4): "Mostre o QR code da sua
 * comanda para a câmera". Sem número digitado. A leitura vai ao restaurante (`check`); recusada, diz
 * o porquê e oferece ler de novo. Sem leitura em 60 s, `onCancel`: o carrinho fica como estava.
 */
export function TabletCardStep<T>({
  title = "Mostre o QR code da sua comanda para a câmera",
  cancelLabel = "Voltar ao carrinho",
  check,
  onRead,
  onCancel,
}: {
  title?: string;
  cancelLabel?: string;
  check: (input: { code: string }) => Promise<ActionResult<T>>;
  /** O código lido e a resposta do restaurante. */
  onRead: (code: string, data: T) => void;
  onCancel: () => void;
}) {
  // A câmera para depois de cada leitura; "Ler de novo" liga outra e conta os 60 s outra vez.
  const [camera, setCamera] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const cancel = useRef(onCancel);
  const mounted = useRef(false);

  useEffect(() => {
    cancel.current = onCancel;
  });
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // Enquanto o restaurante confere, o tempo não acaba.
  useEffect(() => {
    if (busy) return;
    const timer = setTimeout(() => cancel.current(), CARD_STEP_SECONDS * 1000);
    return () => clearTimeout(timer);
  }, [attempt, busy]);

  const onScan = async (text: string) => {
    setCamera(false);
    const code = cardCodeFromScan(text);
    if (!code.ok) return setMessage(messageFor(code.error));
    setBusy(true);
    const r = await check({ code: code.value }).catch(() => null);
    // Quem saiu antes da resposta não recebe a comanda.
    if (!mounted.current) return;
    setBusy(false);
    if (r?.ok) onRead(code.value, r.data);
    else setMessage(r ? r.error.message : NO_ANSWER_TEXT);
  };

  return (
    <div className="grid gap-3">
      <h2 className="font-display text-2xl font-semibold">{title}</h2>
      {camera ? (
        <LazyQrReader
          facingMode="user"
          label="Câmera para ler a comanda"
          fallback="Chame um garçom."
          brief
          onRead={(text) => void onScan(text)}
        />
      ) : busy ? (
        <p role="status" className="text-muted-foreground">
          Conferindo a comanda…
        </p>
      ) : (
        <Button
          type="button"
          size="xl"
          onClick={() => {
            setMessage(null);
            setCamera(true);
            setAttempt((n) => n + 1);
          }}
        >
          Ler de novo
        </Button>
      )}
      {message && <Alert>{message}</Alert>}
      <Button type="button" variant="ghost" size="lg" onClick={onCancel}>
        {cancelLabel}
      </Button>
    </div>
  );
}

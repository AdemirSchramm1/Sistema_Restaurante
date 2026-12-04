"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import type { CardInput } from "@/domain/ordering/tab-card";
import { Alert } from "@/components/ui/alert";
import { burstCode, nextBurst, type Burst } from "./scan-burst";
import type { OpenCardFn } from "./card-scan-field";

/** Campo que recebeu o começo da rajada e o valor que ele tinha antes dela. */
type Field = { el: HTMLInputElement | HTMLTextAreaElement; value: string };

const isField = (t: EventTarget | null): t is HTMLInputElement | HTMLTextAreaElement =>
  t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement;

/** Põe o valor de volta como se a pessoa tivesse digitado: o React também fica sabendo. */
function restore({ el, value }: Field) {
  if (el.value === value) return;
  const proto = el instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

/**
 * Ouve o leitor USB na tela inteira (spec 021, US4-1): uma rajada com o endereço do cartão e o Enter
 * é uma leitura, esteja o foco onde estiver. O Enter da leitura não envia o formulário do foco, e o
 * que o leitor escreveu num campo (o Valor do pagamento) sai dele. `skip` é o campo Ler comanda, que
 * cuida das próprias leituras.
 */
export function useCardScanner(
  onScan: (card: CardInput) => void,
  { now = () => performance.now(), skip }: { now?: () => number; skip?: RefObject<HTMLElement | null> } = {},
) {
  const scan = useRef(onScan);
  const clock = useRef(now);
  useEffect(() => {
    scan.current = onScan;
    clock.current = now;
  });

  useEffect(() => {
    let burst: Burst | null = null;
    let field: Field | null = null;
    const onKey = (e: KeyboardEvent) => {
      if (skip?.current && e.target === skip.current) return;
      if (e.ctrlKey || e.altKey || e.metaKey) {
        burst = null;
        return;
      }
      const at = clock.current();
      if (e.key === "Enter") {
        const code = burstCode(burst, at);
        burst = null;
        if (code === null) return;
        e.preventDefault();
        e.stopPropagation();
        if (field) restore(field);
        scan.current({ code });
        return;
      }
      if (e.key.length !== 1) return; // Shift e outras teclas sem caractere
      const next = nextBurst(burst, e.key, at);
      if (next.text.length === 1) field = isField(e.target) ? { el: e.target, value: e.target.value } : null;
      burst = next;
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [skip]);
}

const NO_ANSWER_TEXT = "Sem resposta do servidor. Tente de novo.";

/**
 * Na conta da comanda (spec 021, US4-1): o caixa lê o cartão do próximo cliente sem voltar ao Caixa.
 * Achou a conta, a ação vai para ela; senão, o aviso aparece aqui.
 */
export function CardScanListener({ open, now }: { open: OpenCardFn; now?: () => number }) {
  const [message, setMessage] = useState<string | null>(null);
  useCardScanner(
    async (card) => {
      setMessage(null);
      const r = await open(card).catch(() => null);
      if (!r) setMessage(NO_ANSWER_TEXT);
      else if (!r.ok) setMessage(r.error.message);
    },
    { now },
  );
  return message ? <Alert>{message}</Alert> : null;
}

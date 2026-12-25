"use client";

import { startTransition, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { ActionResult } from "@/actions/_session";
import type { AccessOrderView } from "@/application/ordering/menu";
import { Button } from "@/components/ui/button";
import { CARD_STEP_SECONDS } from "./card-step-seconds";
import { TabletCardStep } from "./lazy-tablet-card-step";
import { OrderList } from "./my-orders";

/** Os pedidos da conta aberta da comanda lida (spec 021, US5-7). */
export type ListCardOrdersFn = (input: {
  code: string;
}) => Promise<ActionResult<{ label: string; orders: AccessOrderView[] }>>;

type Shown = { label: string; orders: AccessOrderView[] };

/** Por cima do cardápio, como a conferência do pedido. */
const OVERLAY = "fixed inset-0 z-50 grid place-items-end bg-overlay sm:place-items-center";
const PANEL =
  "grid max-h-[90vh] w-full max-w-md grid-cols-1 gap-3 overflow-y-auto rounded-t-xl bg-background p-4 sm:rounded-xl";

/**
 * "Pedidos enviados" do tablet no modo Comanda (clarify Q1): pede a leitura de uma comanda e mostra
 * só os pedidos da conta aberta dela, de todos os canais. Volta ao cardápio com **Voltar ao
 * cardápio** ou depois de 60 s sem toque. Sem leitura, nada aparece: o tablet atende várias comandas.
 */
export function TabletCardOrders({ list }: { list: ListCardOrdersFn }) {
  const [step, setStep] = useState<"closed" | "reading" | Shown>("closed");
  const close = () => setStep("closed");
  const shown = typeof step === "object" ? step : null;

  // 60 s sem toque nos pedidos: volta ao cardápio, sem os pedidos de ninguém na tela.
  useEffect(() => {
    if (!shown) return;
    const expire = () => setStep("closed");
    let timer = setTimeout(expire, CARD_STEP_SECONDS * 1000);
    const touch = () => {
      clearTimeout(timer);
      timer = setTimeout(expire, CARD_STEP_SECONDS * 1000);
    };
    window.addEventListener("pointerdown", touch, { capture: true });
    window.addEventListener("keydown", touch, { capture: true });
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerdown", touch, { capture: true });
      window.removeEventListener("keydown", touch, { capture: true });
    };
  }, [shown]);

  return (
    <section className="grid gap-3" aria-label="Pedidos enviados">
      <h2 className="text-lg font-semibold">Pedidos enviados</h2>
      <p className="text-sm text-muted-foreground">Mostre a sua comanda para ver os pedidos dela.</p>
      <Button
        type="button"
        variant="outline"
        size="lg"
        // Numa transição: se a leitura ainda não chegou, a tela fica como está até ela.
        onClick={() => startTransition(() => setStep("reading"))}
      >
        Ver os pedidos da minha comanda
      </Button>

      {step === "reading" &&
        createPortal(
          <div role="dialog" aria-modal="true" aria-label="Leia a sua comanda" className={OVERLAY}>
            <div className={PANEL}>
              <TabletCardStep
                title="Mostre o QR code da sua comanda para ver os pedidos"
                cancelLabel="Voltar ao cardápio"
                check={list}
                onRead={(_, data) => setStep(data)}
                onCancel={close}
              />
            </div>
          </div>,
          document.body,
        )}

      {shown &&
        createPortal(
          <div role="dialog" aria-modal="true" aria-label={`Pedidos da ${shown.label}`} className={OVERLAY}>
            <div className={PANEL}>
              <h2 className="font-display text-2xl font-semibold">{`Pedidos da ${shown.label}`}</h2>
              {shown.orders.length ? (
                <OrderList orders={shown.orders} />
              ) : (
                <p className="text-muted-foreground">Nenhum pedido aberto nesta comanda.</p>
              )}
              <Button type="button" size="lg" onClick={close}>
                Voltar ao cardápio
              </Button>
            </div>
          </div>,
          document.body,
        )}
    </section>
  );
}

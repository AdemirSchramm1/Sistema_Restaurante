"use client";

import { useState } from "react";
import type { ActionState } from "@/actions/_session";
import { PAYMENT_METHOD_LABELS, type PaymentMethod } from "@/domain/billing/payment";
import { REOPEN_REASON_MAX } from "@/domain/billing/tab";
import { d } from "@/domain/shared/decimal";
import { ActionForm } from "@/components/forms/action-form";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/input";
import { Table, Td, Th } from "@/components/ui/table";
import { brl } from "@/components/ordering/format";
import { timeIn } from "./format";
import { TextLink } from "@/components/ui/text-link";
import { tabOwnerLabel } from "@/domain/ordering/order-origin";

type Action = (prev: ActionState, form: FormData) => Promise<ActionState>;

export type ClosedTabView = {
  id: string;
  /** Dono da conta: a mesa, ou a comanda (spec 021). */
  tableName: string | null;
  cardNumber?: number | null;
  openedAt: string;
  closedAt: string;
  closedByName: string | null;
  subtotal: string;
  /** Cortesias e desconto (spec 024): só quando a conta tem. */
  courtesy?: string;
  discount?: string;
  serviceCharge: string;
  total: string;
};

type Summary = {
  byMethod: { method: PaymentMethod; amount: string }[];
  courtesy?: string;
  discount?: string;
  serviceCharge: string;
  total: string;
};

/** "−R$ 9,00"; sem valor, vazio. */
const minus = (v?: string) => (v && !d(v).isZero() ? `−${brl(d(v))}` : "");

const money = (v: string) => brl(d(v));

/** "Mesa"; no modo Comanda, "Comanda"; no dia da troca de modo, as duas (spec 021, US4-6). */
function ownerHeader(tabs: ClosedTabView[]): string {
  const cards = tabs.filter((t) => t.cardNumber != null).length;
  if (cards === 0) return "Mesa";
  return cards === tabs.length ? "Comanda" : "Mesa ou comanda";
}

/** Contas fechadas no período (spec 011, US6): resumo por forma de pagamento e a lista. */
export function TabsReport({
  tabs,
  summary,
  timezone,
}: {
  tabs: ClosedTabView[];
  summary: Summary;
  timezone: string;
}) {
  const reductions = tabs.some((t) => minus(t.courtesy) || minus(t.discount));
  const summaryReductions = (
    [
      ["Cortesias", minus(summary.courtesy)],
      ["Descontos", minus(summary.discount)],
    ] as const
  ).filter(([, v]) => v);
  if (!tabs.length) return <p className="text-sm text-muted-foreground">Nenhuma conta fechada no período.</p>;
  const day = (at: string) => new Date(at).toLocaleDateString("pt-BR", { timeZone: timezone });
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[1fr_2fr]">
      <Card className="grid content-start gap-2">
        <section aria-label="Resumo do período">
          <CardTitle>Resumo do período</CardTitle>
          <p className="text-sm text-muted-foreground">
            {tabs.length === 1 ? "1 conta fechada" : `${tabs.length} contas fechadas`}
          </p>
          <table className="mt-2 w-full text-sm">
            <tbody>
              {summary.byMethod.map((m) => (
                <tr key={m.method}>
                  <th scope="row" className="py-1 text-left font-normal">
                    {PAYMENT_METHOD_LABELS[m.method]}
                  </th>
                  <td className="py-1 text-right tabular-nums">{money(m.amount)}</td>
                </tr>
              ))}
              {summaryReductions.map(([label, value], i) => (
                <tr key={label} className={i === 0 ? "border-t border-border" : ""}>
                  <th scope="row" className="py-1 text-left font-normal">
                    {label}
                  </th>
                  <td className="py-1 text-right tabular-nums">{value}</td>
                </tr>
              ))}
              <tr className={summaryReductions.length ? "" : "border-t border-border"}>
                <th scope="row" className="py-1 text-left font-normal">
                  Taxa de serviço
                </th>
                <td className="py-1 text-right tabular-nums">{money(summary.serviceCharge)}</td>
              </tr>
              <tr className="font-semibold">
                <th scope="row" className="py-1 text-left">
                  Total das contas
                </th>
                <td className="py-1 text-right tabular-nums">{money(summary.total)}</td>
              </tr>
            </tbody>
          </table>
        </section>
      </Card>
      <Table aria-label="Contas fechadas">
        <thead>
          <tr>
            <Th>Dia</Th>
            <Th>{ownerHeader(tabs)}</Th>
            <Th>Abriu</Th>
            <Th>Fechou</Th>
            <Th>Quem fechou</Th>
            {reductions && (
              <>
                <Th className="text-right">Cortesias</Th>
                <Th className="text-right">Desconto</Th>
              </>
            )}
            <Th className="text-right">Taxa</Th>
            <Th className="text-right">Total</Th>
          </tr>
        </thead>
        <tbody>
          {tabs.map((t) => (
            <tr key={t.id}>
              <Td>{day(t.closedAt)}</Td>
              <Td>
                <TextLink href={`/caixa/${t.id}`}>
                  {tabOwnerLabel({ tableName: t.tableName, cardNumber: t.cardNumber ?? null })}
                </TextLink>
              </Td>
              <Td>{timeIn(t.openedAt, timezone)}</Td>
              <Td>{timeIn(t.closedAt, timezone)}</Td>
              <Td>{t.closedByName ?? ""}</Td>
              {reductions && (
                <>
                  <Td className="text-right tabular-nums">{minus(t.courtesy)}</Td>
                  <Td className="text-right tabular-nums">{minus(t.discount)}</Td>
                </>
              )}
              <Td className="text-right tabular-nums">{money(t.serviceCharge)}</Td>
              <Td className="text-right tabular-nums">{money(t.total)}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}

/** "Reabrir conta" (só gerente): pede o motivo, que fica no histórico da conta. */
export function ReopenTabForm({ tab, action }: { tab: { id: string; version: number }; action: Action }) {
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        Reabrir conta
      </Button>
    );
  return (
    <ActionForm
      action={action}
      hidden={{ tabId: tab.id, version: tab.version }}
      submitLabel="Confirmar reabertura"
      className="grid gap-2"
      aria-label="Reabrir conta"
    >
      <label className="grid gap-1 text-sm font-medium">
        Motivo da reabertura
        <Textarea name="reason" required maxLength={REOPEN_REASON_MAX} rows={2} />
      </label>
      <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
        Voltar
      </Button>
    </ActionForm>
  );
}

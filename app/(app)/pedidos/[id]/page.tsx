import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireContext } from "@/actions/_session";
import { serverDeps } from "@/infra/server";
import { getOrder } from "@/application/ordering/orders";
import { CANCEL_REASON_LABELS, ORDER_STATUS_LABELS } from "@/domain/ordering/order";
import { brl } from "@/components/ordering/format";
import { KitchenNote, LineChanges } from "@/components/ordering/line-changes";
import { Card, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/layout/page-header";
import { orderPlace } from "@/domain/ordering/order-origin";

export const metadata: Metadata = { title: "Pedido" };

export default async function Page({ params }: PageProps<"/pedidos/[id]">) {
  const ctx = await requireContext();
  const { id } = await params;
  const deps = serverDeps();
  const r = await getOrder(deps, ctx, id);
  if (!r.ok) notFound();
  const o = r.value;
  const tz = await deps.tenant(ctx.restaurantId, async (x) => ({
    ok: true as const,
    value: (await x.orderingSettings.get()).timezone,
  }));
  const timeZone = tz.ok ? tz.value : "America/Sao_Paulo";
  const when = (d: Date) => d.toLocaleString("pt-BR", { timeZone, dateStyle: "short", timeStyle: "short" });
  return (
    <div className="grid gap-4">
      <PageHeader
        title={`Pedido ${o.number} · ${o.cardNumber === null ? `Mesa ${o.tableName}` : orderPlace(o)}`}
        back={{ href: "/pedidos", label: "Voltar para os pedidos" }}
        description={
          <>
            {ORDER_STATUS_LABELS[o.status]}
            {o.cancelReason &&
              ` · ${CANCEL_REASON_LABELS[o.cancelReason]}${o.cancelNote ? `: ${o.cancelNote}` : ""}`}{" "}
            ·{" "}
            {o.source === "STAFF"
              ? `lançado por ${o.placedByName ?? "Equipe"} em ${when(o.submittedAt)}`
              : `pelo QR code em ${when(o.submittedAt)}`}
          </>
        }
      />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card className="grid gap-2">
          <CardTitle>O que foi pedido</CardTitle>
          <ul className="grid gap-2">
            {o.lines.map((l, i) => (
              <li key={i}>
                <div className="flex justify-between gap-2">
                  <span>
                    {l.quantity} × {l.productName}
                  </span>
                  <span>{brl(l.unitPrice)} cada</span>
                </div>
                <LineChanges changes={l.changes} />
                <KitchenNote note={l.kitchenNote} />
              </li>
            ))}
          </ul>
          <p className="flex justify-between border-t border-border pt-2 font-semibold">
            <span>Total</span>
            <span>{brl(o.total)}</span>
          </p>
        </Card>
        <Card className="grid gap-2">
          <CardTitle>Situações</CardTitle>
          <ol className="grid gap-1 text-sm">
            {o.events.map((e, i) => (
              <li key={i}>
                {when(e.at)} · {ORDER_STATUS_LABELS[e.toStatus]}
                {e.reason && ` (${CANCEL_REASON_LABELS[e.reason]})`} · {e.userName ?? "Cliente pelo QR code"}
              </li>
            ))}
          </ol>
        </Card>
      </div>
    </div>
  );
}

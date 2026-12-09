import type { CancelReason, OrderSource, OrderStatus } from "@/domain/ordering/order";
import { CANCEL_REASON_LABELS, ORDER_STATUS_LABELS } from "@/domain/ordering/order";
import type { CloseBlocker } from "@/domain/billing/tab";
import { PAYMENT_METHOD_LABELS, isPaymentMethod, type PaymentMethod } from "@/domain/billing/payment";
import { d } from "@/domain/shared/decimal";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardTitle } from "@/components/ui/card";
import { brl } from "@/components/ordering/format";
import { KitchenNote, LineChanges } from "@/components/ordering/line-changes";
import { placedByText } from "@/components/staff-ordering/format";
import { CourtesyControl } from "./discount-forms";
import { pendingText, percent, timeIn } from "./format";

/** Conta da mesa como a tela recebe: dinheiro em string decimal, datas em ISO. */
export type TabDetailView = {
  id: string;
  /** Dono da conta: a mesa, ou a comanda (spec 021). */
  tableName: string | null;
  cardNumber?: number | null;
  status: "OPEN" | "CLOSED";
  openedAt: string;
  closedAt: string | null;
  closedByName: string | null;
  orders: {
    id: string;
    number: number;
    status: OrderStatus;
    cancelReason: CancelReason | null;
    cancelNote: string | null;
    total: string;
    /** Quem lançou (spec 015): sem a origem, a tela não diz. */
    source?: OrderSource;
    placedByName?: string | null;
    /** Na conta da comanda, de onde veio o pedido: "Mesa 12 · Comanda 045" (spec 021, FR-006). */
    place?: string;
    lines: {
      quantity: number;
      productName: string;
      unitPrice: string;
      changes: string[];
      kitchenNote?: string | null;
    }[];
  }[];
  subtotal: string;
  /** Cortesias e desconto (spec 024): só vêm quando a conta tem. */
  courtesy?: string;
  discount?: string;
  courtesies?: {
    id: string;
    orderId: string;
    line: number;
    quantity: number;
    amount: string;
    reason: string;
  }[];
  discountRule?: { kind: "AMOUNT" | "PERCENT"; value: string; reason: string } | null;
  serviceRate: string | null;
  serviceWaived: boolean;
  serviceCharge: string;
  total: string;
  paid: string;
  remaining: string;
  pendingOrders: number;
  blockers: CloseBlocker[];
  payments: {
    id: string;
    method: PaymentMethod;
    amount: string;
    received: string | null;
    change: string | null;
    at: string;
    byName: string | null;
    removedAt: string | null;
    removedByName: string | null;
  }[];
  events: {
    kind: string;
    reason: string | null;
    details?: Record<string, unknown> | null;
    userName: string | null;
    at: string;
  }[];
};

type Order = TabDetailView["orders"][number];
type TabEvent = TabDetailView["events"][number];
type Courtesy = NonNullable<TabDetailView["courtesies"]>[number];
type Action = NonNullable<React.ComponentProps<typeof CourtesyControl>["give"]>;
/** Botões de cortesia do caixa e do gerente, só na conta aberta (spec 024). */
export type CourtesyActions = { give: Action; remove: Action; version: number };

const money = (v: unknown) => (typeof v === "string" ? brl(d(v)) : "");
const method = (v: unknown) => (isPaymentMethod(v) ? PAYMENT_METHOD_LABELS[v] : "");

/** Data local "11/11/2026". */
const dateIn = (at: string, timeZone: string) => new Date(at).toLocaleDateString("pt-BR", { timeZone });

/** Quem fez: a pessoa; sem pessoa, o tablet da mesa ou o cliente pelo QR code. */
const whoText = (e: TabEvent): string =>
  e.userName ?? (e.details?.source === "TABLET" ? "Tablet da mesa" : "Cliente pelo QR code");

/** ". Motivo: ..." (o banco exige motivo na reabertura, na cortesia e no desconto). */
const motive = (e: TabEvent) => `. Motivo: ${e.reason ?? ""}`;

function eventText(e: TabEvent): string {
  const x = e.details ?? {};
  switch (e.kind) {
    case "OPENED":
      return "Conta aberta pelo primeiro pedido";
    case "PAYMENT_ADDED":
      return `Pagamento lançado: ${money(x.amount)}, ${method(x.method)}`;
    case "PAYMENT_REMOVED":
      return `Pagamento tirado: ${money(x.amount)}, ${method(x.method)}`;
    case "SERVICE_WAIVED":
      return "Taxa de serviço tirada";
    case "SERVICE_RESTORED":
      return "Taxa de serviço posta de volta";
    case "CLOSED":
      return `Conta fechada: ${money(x.total)}`;
    case "REOPENED":
      return `Conta reaberta${motive(e)}`;
    case "COURTESY_GIVEN":
      return `Cortesia: ${String(x.quantity)} × ${String(x.product)} (${money(x.amount)})${motive(e)}`;
    case "COURTESY_REMOVED":
      return `Cortesia tirada: ${String(x.quantity)} × ${String(x.product)} (${money(x.amount)})`;
    case "DISCOUNT_SET":
      return x.kind === "PERCENT"
        ? `Desconto de ${percent(String(x.value))} (${money(x.amount)})${motive(e)}`
        : `Desconto de ${money(x.value)}${motive(e)}`;
    case "DISCOUNT_REMOVED":
      return "Desconto tirado";
    default:
      return e.kind;
  }
}

/** Linhas de cortesias e desconto entre o subtotal e o serviço (spec 024), na tela e na impressão. */
export function reductionRows(tab: TabDetailView): { label: string; value: string }[] {
  const rows: { label: string; value: string }[] = [];
  if (tab.courtesy && !d(tab.courtesy).isZero())
    rows.push({ label: "Cortesias", value: `−${brl(d(tab.courtesy))}` });
  if (tab.discount && !d(tab.discount).isZero())
    rows.push({
      label:
        tab.discountRule?.kind === "PERCENT" ? `Desconto ${percent(tab.discountRule.value)}` : "Desconto",
      value: `−${brl(d(tab.discount))}`,
    });
  return rows;
}

function OrderBlock({
  order,
  tabId,
  courtesies,
  actions,
}: {
  order: Order;
  tabId: string;
  courtesies: Courtesy[];
  actions?: CourtesyActions;
}) {
  const cancelled = order.status === "CANCELLED";
  const total = brl(d(order.total));
  return (
    <article
      aria-label={cancelled ? `Pedido ${order.number} (cancelado)` : `Pedido ${order.number}`}
      className={`grid gap-2 rounded-md border border-border p-3 ${cancelled ? "text-muted-foreground" : ""}`}
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Pedido {order.number}</h3>
        {order.place && <span className="text-sm font-medium">{order.place}</span>}
        {order.source && (
          <span className="text-sm text-muted-foreground">
            {placedByText({ source: order.source, placedByName: order.placedByName ?? null })}
          </span>
        )}
        {/* Pedido cancelado sempre tem motivo (orders_cancel_reason no banco). */}
        {cancelled ? (
          <span className="text-sm font-medium">
            {`Cancelado: ${CANCEL_REASON_LABELS[order.cancelReason!]}${order.cancelNote ? ` (${order.cancelNote})` : ""}`}
          </span>
        ) : (
          <Badge tone={order.status === "DELIVERED" ? "success" : "warning"}>
            {ORDER_STATUS_LABELS[order.status]}
          </Badge>
        )}
      </header>
      <ul className="grid gap-1">
        {order.lines.map((l, i) => (
          <li key={i}>
            <div className="flex justify-between gap-2">
              <span>{`${l.quantity} × ${l.productName}`}</span>
              <span className="text-sm text-muted-foreground">{`${brl(d(l.unitPrice))} cada`}</span>
            </div>
            <LineChanges changes={l.changes} />
            <KitchenNote note={l.kitchenNote} />
            {!cancelled && (
              <CourtesyControl
                tabId={tabId}
                version={actions?.version ?? 0}
                orderId={order.id}
                line={i}
                productName={l.productName}
                lineQuantity={l.quantity}
                courtesy={courtesies.find((c) => c.line === i)}
                give={actions?.give}
                remove={actions?.remove}
              />
            )}
          </li>
        ))}
      </ul>
      <p className="flex justify-between gap-2 border-t border-border pt-2 font-medium">
        <span>Total do pedido</span>
        {cancelled ? <del>{total}</del> : <span>{total}</span>}
      </p>
    </article>
  );
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <tr className={strong ? "text-lg font-semibold" : ""}>
      <th scope="row" className="py-1 text-left font-normal">
        {label}
      </th>
      <td className="py-1 text-right tabular-nums">{value}</td>
    </tr>
  );
}

/**
 * Conta da mesa (spec 011, US1): pedidos com as mudanças do cliente, cancelados riscados e fora do
 * total, subtotal, taxa de serviço, total, pago e falta, e o histórico.
 */
export function TabDetail({
  tab,
  timezone,
  courtesyActions,
  children,
}: {
  tab: TabDetailView;
  timezone: string;
  /** Com elas, cada linha de pedido não cancelado ganha o botão Cortesia (spec 024). */
  courtesyActions?: CourtesyActions;
  /** Pagamentos e botões do caixa, logo abaixo do total. */
  children?: React.ReactNode;
}) {
  const remaining = d(tab.remaining);
  const overpaid = remaining.isNegative();
  const closedText =
    tab.closedAt &&
    [
      dateIn(tab.closedAt, timezone) === dateIn(tab.openedAt, timezone)
        ? `Fechada às ${timeIn(tab.closedAt, timezone)}`
        : `Fechada em ${dateIn(tab.closedAt, timezone)} às ${timeIn(tab.closedAt, timezone)}`,
      tab.closedByName ? ` por ${tab.closedByName}` : "",
    ].join("");

  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">
        {`Aberta em ${dateIn(tab.openedAt, timezone)} às ${timeIn(tab.openedAt, timezone)}`}
      </p>
      {closedText && <p className="font-medium">{closedText}</p>}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card className="grid content-start gap-3">
          <CardTitle>Pedidos</CardTitle>
          {tab.pendingOrders > 0 && (
            <p className="text-sm font-medium text-warning-soft-foreground">
              {pendingText(tab.pendingOrders)}
            </p>
          )}
          {tab.orders.map((o) => (
            <OrderBlock
              key={o.id}
              order={o}
              tabId={tab.id}
              courtesies={(tab.courtesies ?? []).filter((c) => c.orderId === o.id)}
              actions={courtesyActions}
            />
          ))}
        </Card>

        <div className="grid content-start gap-4">
          <Card className="grid gap-2">
            <section aria-label="Total da conta">
              <CardTitle>Total da conta</CardTitle>
              <table className="mt-2 w-full">
                <tbody>
                  <Row label="Subtotal" value={brl(d(tab.subtotal))} />
                  {reductionRows(tab).map((r) => (
                    <Row key={r.label} {...r} />
                  ))}
                  {tab.serviceRate !== null && (
                    <Row
                      label={`Serviço ${percent(tab.serviceRate)}${tab.serviceWaived ? " (tirado)" : ""}`}
                      value={brl(d(tab.serviceCharge))}
                    />
                  )}
                  <Row label="Total" value={brl(d(tab.total))} strong />
                  <Row label="Pago" value={brl(d(tab.paid))} />
                  {overpaid ? (
                    <Row label="Pago a mais" value={brl(remaining.abs())} strong />
                  ) : (
                    <Row label="Falta" value={brl(remaining)} strong />
                  )}
                </tbody>
              </table>
            </section>
            {overpaid && (
              <Alert tone="error">
                <p>O que foi pago passou do total da conta (um pedido foi cancelado depois do pagamento).</p>
                <p>Tire um pagamento e lance de novo com o valor certo.</p>
              </Alert>
            )}
          </Card>

          {children}

          <Card className="grid gap-2">
            <CardTitle>Histórico da conta</CardTitle>
            <ol className="grid gap-1 text-sm">
              {tab.events.map((e, i) => (
                <li key={i}>{`${timeIn(e.at, timezone)} · ${eventText(e)} · ${whoText(e)}`}</li>
              ))}
            </ol>
          </Card>
        </div>
      </div>
    </div>
  );
}

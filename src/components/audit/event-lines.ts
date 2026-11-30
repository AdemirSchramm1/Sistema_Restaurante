import { d } from "@/domain/shared/decimal";
import { ORDER_STATUS_LABELS, CANCEL_REASON_LABELS, type CancelReason } from "@/domain/ordering/order";
import { PAYMENT_METHOD_LABELS, type PaymentMethod } from "@/domain/billing/payment";
import {
  ENTRY_KIND_LABELS,
  WITHDRAWAL_REASON_LABELS,
  type EntryKind,
  type WithdrawalReason,
} from "@/domain/cash/entries";
import { MOVEMENT_TYPE_LABELS, type MovementType } from "@/domain/inventory/movement";
import { brl } from "@/components/ordering/format";
import { outcomeText } from "@/components/cash/format";

/**
 * O que aconteceu nos registros do dia que não são "campo: antes → depois": pagamento, sangria,
 * contagem, fechamento, pedido, lançamento de estoque e tablet. Sem isso a Auditoria mostrava
 * "Alterou" sem dizer o quê, e a situação vinha em inglês (ensaio de um dia inteiro, 2026-11-29).
 */

type Obj = Record<string, unknown>;
/** Dinheiro como a trilha guarda: "160.16". */
type Money = string;

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

/** Situação de cada registro, na língua de quem usa. */
const STATUS_LABELS: Record<string, Record<string, string>> = {
  order: ORDER_STATUS_LABELS,
  table_tab: { OPEN: "Aberta", CLOSED: "Fechada" },
  adjustment_request: {
    PENDING: "Esperando aprovação",
    APPROVED: "Aprovado",
    REJECTED: "Recusado",
    CANCELLED: "Cancelado",
  },
  invitation: { PENDING: "Esperando resposta", ACCEPTED: "Aceito", REVOKED: "Cancelado", EXPIRED: "Vencido" },
};

/** A situação traduzida pela entidade; valor que não se conhece aparece como veio. */
export const statusValue = (entity: string | undefined, v: unknown): unknown =>
  STATUS_LABELS[entity ?? ""]?.[v as string] ?? v;

const TABLET_EVENTS: Record<string, string> = {
  link_created: "link criado",
  bound: "ligado",
  released: "desligado",
  link_rotated: "link trocado",
};

const note = (v: unknown) => (v ? [`Observação: ${v as string}`] : []);

type Payment = { method: string; amount: Money; received?: Money | null; change?: Money | null };
function paymentLine(verb: string, p: Payment): string {
  const base = `${verb}: ${brl(p.amount)}, ${PAYMENT_METHOD_LABELS[p.method as PaymentMethod]}`;
  return p.change && !d(p.change).isZero()
    ? `${base} (recebido ${brl(p.received!)}, troco ${brl(p.change)})`
    : base;
}

type Entry = { kind: EntryKind; amount: Money; reason?: WithdrawalReason | null; note?: string | null };
const entryLines = (e: Entry): string[] => [
  `${ENTRY_KIND_LABELS[e.kind]}: ${brl(e.amount)}${e.reason ? `, ${WITHDRAWAL_REASON_LABELS[e.reason]}` : ""}`,
  ...note(e.note),
];

type Closed = { expected: Money; counted: Money; difference: Money; kept: Money; note?: string | null };
function closedLines(c: Closed): string[] {
  const diff = d(c.difference);
  const outcome = outcomeText(diff.isZero() ? "BALANCED" : diff.gt(0) ? "OVER" : "SHORT", c.difference);
  return [
    `Fechou: esperado ${brl(c.expected)}, contado ${brl(c.counted)}, ${outcome}`,
    `Fica na gaveta: ${brl(c.kept)}`,
    ...note(c.note),
  ];
}

/**
 * Linhas dos acontecimentos que o registro guarda, no formato que o próprio código grava
 * (caixa: `cash/sessions`, `cash/entries`, `cash/closing`; conta: `billing/payments`, `billing/tabs`;
 * pedido: `ordering/kitchen`, `ordering/staff-orders`; tablet: `ordering/tablets`).
 */
export function eventLines(entity: string | undefined, action: string, c: Obj): string[] {
  const out: string[] = [];
  if (isObj(c.opened)) {
    const o = c.opened as { openingFloat: Money; note?: string | null };
    out.push(`Troco inicial: ${brl(o.openingFloat)}`, ...note(o.note));
  }
  if (isObj(c.entryAdded)) out.push(...entryLines(c.entryAdded as Entry));
  if (isObj(c.entryRemoved)) {
    const e = c.entryRemoved as Entry;
    out.push(`${e.kind === "SUPPLY" ? "Reforço tirado" : "Sangria tirada"}: ${brl(e.amount)}`);
  }
  if (isObj(c.counted)) out.push(`Contagem: ${brl((c.counted as { counted: Money }).counted)}`);
  if (isObj(c.closed)) out.push(...closedLines(c.closed as Closed));
  if (isObj(c.paymentAdded)) out.push(paymentLine("Pagamento lançado", c.paymentAdded as Payment));
  if (isObj(c.paymentRemoved)) out.push(paymentLine("Pagamento tirado", c.paymentRemoved as Payment));
  if (typeof c.tablet === "string") out.push(`Tablet: ${TABLET_EVENTS[c.tablet] ?? c.tablet}`);
  // Reabrir a conta guarda o motivo digitado; cancelar o pedido, o motivo da lista.
  if (typeof c.reason === "string") out.push(`Motivo: ${c.reason}`);
  if (typeof c.cancelReason === "string")
    out.push(`Motivo: ${CANCEL_REASON_LABELS[c.cancelReason as CancelReason]}`, ...note(c.cancelNote));
  if (action === "CREATE" && entity === "order" && typeof c.total === "string")
    out.push(`Total: ${brl(c.total)}`);
  if (action === "CREATE" && entity === "stock_movement" && typeof c.type === "string")
    out.push(`${MOVEMENT_TYPE_LABELS[c.type as MovementType]}: ${(c.quantity as string).replace(".", ",")}`);
  return out;
}

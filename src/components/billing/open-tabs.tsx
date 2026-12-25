import { Link } from "@/components/ui/link";
import { CookingPot, Wallet } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { d } from "@/domain/shared/decimal";
import { brl } from "@/components/ordering/format";
import { tabOwnerLabel } from "@/domain/ordering/order-origin";
import { cardPlacesText, pendingText, sinceText } from "./format";
import { OPEN_TABS_GRID } from "./open-tabs-grid";

export type OpenTabCard = {
  id: string;
  /** Mesa dona da conta; nula na conta da comanda. */
  tableName: string | null;
  /** Comanda dona da conta, com as mesas onde pediu e se pediu pelo celular (spec 021). */
  card?: { number: number; tables: string[]; phone: boolean } | null;
  openedAt: string;
  total: string;
  remaining: string;
  pendingOrders: number;
};

/** O que falta pagar, em texto (não só cor). Nada pago ainda: só o total aparece. */
function paidState(t: OpenTabCard): string | null {
  const remaining = d(t.remaining);
  if (remaining.isZero()) return "Pago";
  if (remaining.isNegative()) return "Pago a mais";
  return remaining.equals(d(t.total)) ? null : `Falta ${brl(remaining)}`;
}

/** O cartão de uma conta aberta, com o link para ela: a mesa ou a comanda, o total e o que falta. */
export function OpenTabLink({ tab: t, serverNow }: { tab: OpenTabCard; serverNow: string }) {
  const state = paidState(t);
  return (
    <Link
      href={`/caixa/${t.id}`}
      className="grid gap-1.5 rounded-xl border border-border bg-card p-4 shadow-xs transition hover:border-primary hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <span className="flex items-baseline justify-between gap-2">
        <strong className="font-display text-2xl font-semibold">
          {tabOwnerLabel({ tableName: t.tableName, cardNumber: t.card?.number ?? null })}
        </strong>
        <span className="text-sm text-muted-foreground">{sinceText(t.openedAt, serverNow)}</span>
      </span>
      {t.card && (
        <span className="text-sm text-muted-foreground">{cardPlacesText(t.card.tables, t.card.phone)}</span>
      )}
      <span className="text-xl font-semibold tabular-nums">{brl(d(t.total))}</span>
      {state && <span className="text-sm font-medium">{state}</span>}
      {t.pendingOrders > 0 && (
        <span className="inline-flex items-center gap-1.5 text-sm font-medium text-warning-soft-foreground">
          <CookingPot aria-hidden="true" className="size-4" />
          {pendingText(t.pendingOrders)}
        </span>
      )}
    </Link>
  );
}

/** Nenhuma conta aberta: as mesas, ou as comandas no modo Comanda (`cards`, spec 021). */
export function NoOpenTabs({ cards = false }: { cards?: boolean }) {
  return cards ? (
    <EmptyState icon={Wallet} title="Nenhuma comanda com conta aberta.">
      A conta abre sozinha no primeiro pedido da comanda.
    </EmptyState>
  ) : (
    <EmptyState icon={Wallet} title="Nenhuma mesa com conta aberta.">
      A conta abre sozinha no primeiro pedido da mesa.
    </EmptyState>
  );
}

/**
 * Caixa (spec 011, US1): mesas com conta aberta, a mais antiga primeiro. No modo Comanda (spec 021),
 * os mesmos cartões vão para o Ler comanda (`CardDesk`), já desenhados aqui no servidor.
 */
export function OpenTabs({ tabs, serverNow }: { tabs: OpenTabCard[]; serverNow: string }) {
  if (!tabs.length) return <NoOpenTabs />;
  return (
    <ul className={OPEN_TABS_GRID}>
      {tabs.map((t) => (
        <li key={t.id}>
          <OpenTabLink tab={t} serverNow={serverNow} />
        </li>
      ))}
    </ul>
  );
}

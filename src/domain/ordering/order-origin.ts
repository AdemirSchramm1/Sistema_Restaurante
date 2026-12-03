import { tableWithSource, type OrderSource } from "./order";
import { cardLabel } from "./tab-card";

/**
 * De onde veio o pedido, nas telas da equipe (spec 021, FR-006). No modo mesa é o texto das specs
 * 009 a 016 ("Mesa 12", "Mesa 12 · tablet"); no modo Comanda a comanda vem no fim, e o pedido do
 * celular, que não tem mesa, diz "Comanda 045 · celular".
 */
export function orderPlace(o: {
  tableName: string | null;
  source: OrderSource;
  cardNumber: number | null;
}): string {
  if (o.tableName === null) return `${cardLabel(o.cardNumber!)} · celular`;
  const table = `Mesa ${tableWithSource(o.tableName, o.source)}`;
  return o.cardNumber === null ? table : `${table} · ${cardLabel(o.cardNumber)}`;
}

/** A conta é da mesa ("Mesa 12") ou da comanda ("Comanda 045"). */
export const tabOwnerLabel = (o: { tableName: string | null; cardNumber: number | null }): string =>
  o.cardNumber === null ? `Mesa ${o.tableName}` : cardLabel(o.cardNumber);

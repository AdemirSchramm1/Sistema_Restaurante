import type { Deps, Repos } from "../ports";
import type { NewOrder } from "./ports";
import type { PricedLine } from "@/domain/ordering/checkout";
import { orderTotal } from "@/domain/ordering/order-lines";
import { orderFitsMode } from "@/domain/ordering/tab-mode";
import type { Decimal } from "@/domain/shared/decimal";
import { err, ok, type Result } from "@/domain/shared/result";

/**
 * Grava o pedido já conferido, do QR code (009) ou da equipe (015): conta aberta da mesa, ou da
 * comanda (spec 021) (abre uma com a taxa de agora; spec 011, FR-001), número do dia, pedido, linhas
 * e o evento Recebido. O `OPENED` da conta leva quem lançou (spec 015, FR-007) e de onde veio o
 * pedido, para o histórico dizer "Tablet da mesa" ou "Cliente pelo QR code". `null`: o mesmo envio
 * chegou primeiro por outro toque (nada do pedido fica gravado).
 *
 * A taxa e o modo de conta vêm numa leitura só, com a linha do restaurante travada (`for key share`)
 * até o fim: a troca de modo espera este pedido, ou este pedido espera a troca e segue o modo novo.
 * Pedido que não cabe no modo (tela de antes da troca): `TAB_MODE_CHANGED`, sem gravar nada (R4).
 */
export async function saveOrder(
  deps: Deps,
  repos: Repos,
  input: {
    tableId: string | null;
    /** A comanda do pedido no modo Comanda (spec 021). */
    cardId?: string | null;
    origin: NewOrder["origin"];
    clientRequestId: string;
    businessDay: string;
    now: Date;
    lines: PricedLine[];
  },
): Promise<Result<{ orderId: string; number: number; total: Decimal; tabId: string } | null>> {
  const orderId = deps.ids.next();
  const total = orderTotal(input.lines);
  const cardId = input.cardId ?? null;
  const settings = await repos.billingSettings.forOrder();
  if (!orderFitsMode(settings.tabMode, cardId)) return err("TAB_MODE_CHANGED");
  const rate = settings.serviceChargeRate;
  const tab = cardId
    ? await repos.tabs.openForCardOrder(cardId, input.now, rate)
    : // Fora do modo Comanda todo pedido tem mesa (orders_owner_shape no banco).
      await repos.tabs.openForOrder(input.tableId!, input.now, rate);
  if (tab.opened)
    await repos.tabs.addEvent({
      id: deps.ids.next(),
      tabId: tab.id,
      kind: "OPENED",
      details: { orderId, source: input.origin.source },
      userId: input.origin.source === "STAFF" ? input.origin.placedBy : null,
      at: input.now,
    });
  const saved = await repos.orders.insert({
    id: orderId,
    tableId: input.tableId,
    ...(cardId && { cardId }),
    tabId: tab.id,
    origin: input.origin,
    clientRequestId: input.clientRequestId,
    businessDay: input.businessDay,
    total,
    submittedAt: input.now,
    lines: input.lines,
  });
  return ok(saved ? { orderId, number: saved.number, total, tabId: tab.id } : null);
}

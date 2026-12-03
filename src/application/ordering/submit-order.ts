import type { Deps, Repos } from "../ports";
import type { OrderRecord } from "./ports";
import { accessFromCookie, loadAccess, modeChangedError, type MenuCookies } from "./menu-access";
import { parseOrderInput } from "./order-input";
import { saveOrder } from "./save-order";
import { usableCard } from "./tab-cards";
import { canSubmitWith, ordersLimit } from "@/domain/ordering/menu-access";
import { businessDay } from "@/domain/ordering/business-day";
import { checkOrder } from "@/domain/ordering/checkout";
import { err, ok, type Result } from "@/domain/shared/result";

/**
 * Enviar pedido pelo celular (spec 009 US2, spec 010 US3; contracts/public-routes.md) ou pelo tablet
 * fixo na mesa (spec 016, US4): no tablet, sem prazo e sem o limite de pedidos. No modo Comanda, o
 * tablet manda o código da comanda lido pela câmera a cada envio (spec 021, US5).
 */

export type SubmitOrderResult = { orderId: string; number: number; total: string; status: "RECEIVED" };

/**
 * O acesso vem só do cookie. Conferências na ordem do contrato, todas na mesma transação; nada é
 * gravado se algo mudou (indisponível, escolha que saiu, preço).
 */
export async function submitOrder(
  deps: Deps,
  cookie: MenuCookies,
  raw: unknown,
): Promise<Result<SubmitOrderResult>> {
  const input = parseOrderInput(raw);
  if (!input.ok) return input;
  const found = await accessFromCookie(deps, cookie);
  if (!found.ok) return found;

  return deps.tenant(found.value.restaurantId, async (repos) => {
    const loaded = await loadAccess(repos, found.value.menuAccessId);
    if (!loaded.ok) return loaded;
    const { access, table, settings } = loaded.value;
    const now = deps.clock.now();
    // Tablet liberado ou com link trocado (spec 016).
    if (access.endReason === "RELEASED") return err("TABLET_RELEASED");
    if (access.endReason === "LINK_ROTATED") return err("TABLET_LINK_INVALID");
    // Conta fechada pelo caixa (spec 011): o celular precisa ler o QR code de novo.
    if (access.endReason === "TAB_CLOSED") return err("TABLE_TAB_CLOSED");
    // Modo de conta trocado com o cardápio aberto (spec 021, US1-4).
    if (access.endReason === "MODE_CHANGED") return err(modeChangedError(access));
    if (!canSubmitWith(access, now)) return err("ACCESS_EXPIRED");
    // Só o tablet lê a comanda; o celular nunca manda uma (spec 021, research R9).
    const { cardCode } = input.value;
    if (cardCode !== undefined && access.kind !== "TABLET") return err("VALIDATION");
    /**
     * O mesmo envio devolve o mesmo pedido. Com outra comanda (a rede caiu, o cliente cancelou e leu
     * outro cartão), recusa: o pedido já foi para a primeira, e o tablet diria que foi para esta.
     */
    const answer = (o: OrderRecord, cardId: string | null): Result<SubmitOrderResult> =>
      cardCode !== undefined && o.cardId !== cardId
        ? err("REQUEST_REUSED")
        : ok(view(o.id, o.number, o.total.toFixed(2)));

    const same = await repos.orders.findByClientRequest(access.id, input.value.clientRequestId);
    if (same) return answer(same, await (cardCode === undefined ? null : cardIdOf(repos, cardCode)));
    if (!table.active) return err("TABLE_INACTIVE");
    if (!settings.acceptingQrOrders) return err("ORDERING_PAUSED");
    const card = await (cardCode === undefined ? null : usableCard(repos, { code: cardCode }));
    if (card && !card.ok) return card;
    const cardId = card ? card.value.id : null;

    const today = businessDay(now, settings.timezone);
    const sent = ordersLimit(access.kind) === null ? 0 : await repos.orders.countForAccess(access.id);
    const catalog = await repos.menu.catalog(
      input.value.lines.map((l) => l.recipeId),
      today,
    );
    const priced = checkOrder(input.value.lines, catalog, sent);
    if (!priced.ok) return priced;

    const result = await saveOrder(deps, repos, {
      tableId: table.id,
      cardId,
      origin: { source: access.kind, menuAccessId: access.id },
      clientRequestId: input.value.clientRequestId,
      businessDay: today,
      now,
      lines: priced.value,
    });
    // O modo mudou com o cardápio aberto: o celular diz o modo novo (spec 021, US1-4).
    if (!result.ok) return access.kind === "QR" ? err(modeChangedError(access)) : result;
    const saved = result.value;
    if (!saved) {
      // Outro toque com o mesmo id chegou primeiro e já gravou: o índice único só recusa pedido que existe.
      const first = (await repos.orders.findByClientRequest(access.id, input.value.clientRequestId))!;
      return answer(first, cardId);
    }
    return ok(view(saved.orderId, saved.number, saved.total.toFixed(2)));
  });
}

/** A comanda do código, ou nenhuma (código que não é de comanda deste restaurante). */
const cardIdOf = async (repos: Repos, code: string) => (await repos.tabCards.find({ code }))?.id ?? null;

const view = (orderId: string, number: number, total: string): SubmitOrderResult => ({
  orderId,
  number,
  total,
  status: "RECEIVED",
});

import type { Deps, Repos } from "../ports";
import type { OrderRecord } from "./ports";
import {
  accessFromCookie,
  cardModeError,
  closedAccessError,
  inactiveOwnerError,
  loadAccess,
  modeChangedError,
  type MenuCookies,
} from "./menu-access";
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
 * tablet manda o código da comanda lido pela câmera a cada envio (spec 021, US5), e o celular que leu
 * o QR code da comanda pede nela, sem mesa (US6).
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
    // Envios em paralelo do mesmo acesso, em qualquer instância, passam um de cada vez (spec 028, US3).
    const loaded = await loadAccess(repos, found.value.menuAccessId, { lockOrders: true });
    if (!loaded.ok) return loaded;
    const { access, settings } = loaded.value;
    const now = deps.clock.now();
    /**
     * Tablet liberado ou com link trocado (016); conta fechada pelo caixa (011), e o celular lê o QR
     * code de novo; modo de conta trocado com o cardápio aberto e comanda com outro QR code (021);
     * prazo do QR code, com a tolerância de quem tocou em Confirmar no último segundo (009).
     */
    const closed = closedAccessError(access, now, canSubmitWith);
    // Sem nenhuma comanda no restaurante, "use a sua comanda" não ajuda: diz o motivo (validação B1.6).
    if (closed) return err(closed === "CARD_MODE" ? cardModeError(settings) : closed);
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
    const inactive = inactiveOwnerError(loaded.value);
    if (inactive) return err(inactive);
    if (!settings.acceptingQrOrders) return err("ORDERING_PAUSED");
    const card = await (cardCode === undefined ? null : usableCard(repos, { code: cardCode }));
    if (card && !card.ok) return card;
    // A comanda lida pelo tablet, ou a do acesso pelo QR code da comanda (spec 021, US6).
    const cardId = card ? card.value.id : access.cardId;

    const today = businessDay(now, settings.timezone);
    const sent = ordersLimit(access.kind) === null ? 0 : await repos.orders.countForAccess(access.id);
    const catalog = await repos.menu.catalog(
      input.value.lines.map((l) => l.recipeId),
      today,
    );
    const priced = checkOrder(input.value.lines, catalog, sent);
    if (!priced.ok) return priced;

    const result = await saveOrder(deps, repos, {
      // Pelo QR code da comanda, o pedido não tem mesa (spec 021, US6-3).
      tableId: access.tableId,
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

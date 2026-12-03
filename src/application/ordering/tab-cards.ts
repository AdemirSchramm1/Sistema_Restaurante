import type { Deps, Repos } from "../ports";
import type { RequestContext } from "../context";
import { authorize, auditStamp } from "../shared";
import { isId } from "../form-input";
import type { TabCardRow } from "./ports";
import type { Decimal } from "@/domain/shared/decimal";
import { err, ok, type Result } from "@/domain/shared/result";
import {
  CARD_NUMBER_MAX,
  CARD_RANGE_BATCH,
  cardLabel,
  cardRange,
  isCardNumber,
  numberRanges,
  parseCardNumber,
  type CardInput,
} from "@/domain/ordering/tab-card";

/**
 * Cadastro das comandas (spec 021, US2), só para o gerente. O código do QR code só sai pela folha de
 * impressão: nunca vai para a auditoria (que guarda o número da comanda e, na troca, só a hora).
 */

const ENTITY = "tab_card";

export const CARD_FILTERS = ["FREE", "IN_USE", "INACTIVE"] as const;
export type CardFilter = (typeof CARD_FILTERS)[number];

export type CardListRow = {
  id: string;
  number: number;
  label: string;
  active: boolean;
  version: number;
  /** Conta aberta, com o total dos pedidos não cancelados (sem a taxa). */
  tab: { id: string; total: Decimal } | null;
};

export type CardCounts = { total: number; free: number; inUse: number; inactive: number };

/**
 * A comanda pelo código do cartão ou pelo número, com a conta aberta: código que não é deste
 * restaurante (ou não existe) é "Comanda inválida." (FR-014); número que não existe diz o número.
 */
export async function findCard(repos: Repos, by: CardInput): Promise<Result<TabCardRow>> {
  const card = await repos.tabCards.find(by);
  if (card) return ok(card);
  return "code" in by ? err("CARD_INVALID") : err("CARD_NOT_FOUND", undefined, { number: by.number });
}

/** A comanda que recebe pedido (spec 021, US3-5): como `findCard`, e a inativa diz o número. */
export async function usableCard(repos: Repos, by: CardInput): Promise<Result<TabCardRow>> {
  const card = await findCard(repos, by);
  if (card.ok && !card.value.active) return err("CARD_INACTIVE", undefined, { number: card.value.number });
  return card;
}

/** Filtro pelo número da comanda (Contas fechadas e Vendas, US4-6): sem filtro, ou de 1 a 9999. */
export const checkCardFilter = (cardNumber: number | undefined): Result<void> =>
  cardNumber === undefined || isCardNumber(cardNumber)
    ? ok(undefined)
    : err("INVALID_CARD_NUMBER", "cardNumber");

const matches: Record<CardFilter, (c: CardListRow) => boolean> = {
  FREE: (c) => c.active && c.tab === null,
  IN_USE: (c) => c.tab !== null,
  INACTIVE: (c) => !c.active,
};

/** Situação de cada comanda (Livre, Em uso, Inativa), com filtro e busca pelo número. */
export async function listCards(
  deps: Deps,
  ctx: RequestContext,
  input: { status?: CardFilter | null; search?: string | null },
): Promise<Result<{ cards: CardListRow[]; counts: CardCounts }>> {
  const allowed = await authorize(deps, ctx, "card.manage", ENTITY);
  if (!allowed.ok) return allowed;
  return deps.tenant(ctx.restaurantId, async (repos) => {
    const all: CardListRow[] = (await repos.tabCards.list()).map((c) => ({
      id: c.id,
      number: c.number,
      label: cardLabel(c.number),
      active: c.active,
      version: c.version,
      tab: c.openTab && { id: c.openTab.id, total: c.openTab.total },
    }));
    const counts = {
      total: all.length,
      free: all.filter(matches.FREE).length,
      inUse: all.filter(matches.IN_USE).length,
      inactive: all.filter(matches.INACTIVE).length,
    };
    const text = input.search?.trim() ?? "";
    // A busca é pelo número inteiro ("45" ou "045"); o que não é número não acha nada.
    const number = text ? parseCardNumber(text) : null;
    const cards = all.filter(
      (c) =>
        (!input.status || matches[input.status](c)) && (!text || (number !== null && c.number === number)),
    );
    return ok({ cards, counts });
  });
}

/** "Criar comandas" de `from` a `to`: cria as que faltam e diz quais já existiam. */
export async function createCards(
  deps: Deps,
  ctx: RequestContext,
  input: { from: number; to: number },
): Promise<Result<{ created: number[]; existing: number[] }>> {
  const allowed = await authorize(deps, ctx, "card.manage", ENTITY);
  if (!allowed.ok) return allowed;
  const numbers = cardRange(input.from, input.to);
  if (!numbers.ok) return numbers;
  return deps.tenant(ctx.restaurantId, async (repos) => {
    const created = await repos.tabCards.insertMissing(
      numbers.value.map((number) => ({ id: deps.ids.next(), number, qrToken: deps.tokens.create().token })),
      auditStamp(deps, ctx),
    );
    if (created.length)
      await repos.audit.record({
        entity: ENTITY,
        entityId: null,
        action: "CREATE",
        changes: { cards: numberRanges(created) },
        userId: ctx.userId,
        origin: ctx.origin,
      });
    const made = new Set(created);
    return ok({ created, existing: numbers.value.filter((n) => !made.has(n)) });
  });
}

/**
 * "Trocar QR code" (cartão copiado ou fotografado): o código antigo para na hora e os celulares que
 * abriram o cardápio com ele perdem o acesso (`CARD_ROTATED`).
 */
export async function rotateCardQr(
  deps: Deps,
  ctx: RequestContext,
  input: { id: string; version: number },
): Promise<Result<void>> {
  if (!isId(input.id)) return err("NOT_FOUND");
  const allowed = await authorize(deps, ctx, "card.manage", ENTITY, input.id);
  if (!allowed.ok) return allowed;
  return deps.tenant(ctx.restaurantId, async (repos) => {
    const card = await repos.tabCards.get(input.id);
    if (!card) return err("NOT_FOUND");
    const stamp = auditStamp(deps, ctx);
    const r = await repos.tabCards.rotateQr(input.id, deps.tokens.create().token, input.version, stamp);
    if (!r.ok) return r;
    await repos.menuAccesses.endOpenForCard(input.id, stamp.at, "CARD_ROTATED");
    await repos.audit.record({
      entity: ENTITY,
      entityId: input.id,
      action: "UPDATE",
      changes: { card: card.number, qrRotatedAt: [null, stamp.at.toISOString()] },
      userId: ctx.userId,
      origin: ctx.origin,
    });
    return ok(undefined);
  });
}

/** Inativar (perdida, quebrada) e Reativar. A conta aberta da comanda inativa continua no Caixa. */
export async function setCardActive(
  deps: Deps,
  ctx: RequestContext,
  input: { id: string; active: boolean; version: number },
): Promise<Result<void>> {
  if (!isId(input.id)) return err("NOT_FOUND");
  const allowed = await authorize(deps, ctx, "card.manage", ENTITY, input.id);
  if (!allowed.ok) return allowed;
  return deps.tenant(ctx.restaurantId, async (repos) => {
    const card = await repos.tabCards.get(input.id);
    if (!card) return err("NOT_FOUND");
    if (card.active === input.active) return err("NO_CHANGE", undefined, { active: input.active });
    const r = await repos.tabCards.setActive(input.id, input.active, input.version, auditStamp(deps, ctx));
    if (!r.ok) return r;
    await repos.audit.record({
      entity: ENTITY,
      entityId: input.id,
      action: input.active ? "REACTIVATE" : "DEACTIVATE",
      changes: { card: card.number, active: [card.active, input.active] },
      userId: ctx.userId,
      origin: ctx.origin,
    });
    return ok(undefined);
  });
}

export type CardQr = { id: string; number: number; label: string; url: string; svg: string };

/**
 * Cartões para imprimir: as comandas ativas de `from` a `to` (sem faixa, todas), até 500 de uma vez.
 * O QR code é o endereço `/c/{código}`, que o celular do cliente abre direto.
 */
export async function cardQrCodes(
  deps: Deps,
  ctx: RequestContext,
  input: { from?: number; to?: number },
): Promise<Result<{ restaurantName: string; cards: CardQr[] }>> {
  const allowed = await authorize(deps, ctx, "card.manage", ENTITY);
  if (!allowed.ok) return allowed;
  const from = input.from ?? 1;
  const to = input.to ?? CARD_NUMBER_MAX;
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to > CARD_NUMBER_MAX || from > to)
    return err("INVALID_CARD_RANGE");
  return deps.tenant(ctx.restaurantId, async (repos) => {
    const rows = (await repos.tabCards.codes(from, to)).filter((c) => c.active);
    if (rows.length > CARD_RANGE_BATCH) return err("INVALID_CARD_RANGE");
    const settings = await repos.orderingSettings.get();
    const base = deps.appUrl.replace(/\/+$/, "");
    const cards = await Promise.all(
      rows.map(async (c) => {
        const url = `${base}/c/${c.qrToken}`;
        return { id: c.id, number: c.number, label: cardLabel(c.number), url, svg: await deps.qr.svg(url) };
      }),
    );
    return ok({ restaurantName: settings.restaurantName, cards });
  });
}

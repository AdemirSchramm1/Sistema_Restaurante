import type { Deps, Repos } from "../ports";
import {
  accessExpiresAt,
  isAccessOpen,
  type MenuAccessEndReason,
  type MenuAccessKind,
  type MenuAccessTimes,
} from "@/domain/ordering/menu-access";
import { err, ok, type Result } from "@/domain/shared/result";
import { scanLimitEntries, type ScanLimitName } from "@/domain/ordering/scan-limits";
import { recordTablet } from "./tablets";

/** Acesso ao cardápio de 20 minutos desde a leitura do QR code (spec 009, US3, research R2). */

export type AccessOrigin = { ip: string | null; userAgent: string | null };

/** Encerra o acesso do cookie antigo deste celular, em qualquer restaurante. */
async function endPrevious(deps: Deps, cookie: string | null) {
  if (!cookie) return;
  const prev = await deps.global.menuAccessByTokenHash(deps.tokens.hash(cookie));
  // O cookie do QR code nunca aponta para um tablet, mas a regra fica explícita (spec 016).
  if (!prev || prev.kind !== "QR") return;
  await deps.tenant(prev.restaurantId, async (repos) => {
    await repos.menuAccesses.end(prev.menuAccessId, deps.clock.now(), "RESCAN");
    return ok(undefined);
  });
}

/**
 * Leitura do QR code. Token desconhecido: `NOT_FOUND` (a mesma resposta para token de outro
 * restaurante). Mesa inativa e chave desligada não abrem acesso.
 */
export async function openMenuAccess(
  deps: Deps,
  input: { qrToken: string; previousCookie: string | null; origin: AccessOrigin },
): Promise<Result<{ cookie: string; expiresAt: Date }>> {
  const limit = await countScan(deps, "tableScan", input.qrToken, input.origin.ip);
  if (!limit.allowed) {
    const table = await deps.global.tableByQrToken(input.qrToken);
    return keepOpenAccess(deps, input.previousCookie, table && { ...table, cardId: null }, limit);
  }
  const table = input.qrToken ? await deps.global.tableByQrToken(input.qrToken) : null;
  if (!table) return err("NOT_FOUND");
  if (!table.active) return err("TABLE_INACTIVE");
  const paused = await deps.tenant(table.restaurantId, async (repos) => {
    const settings = await repos.orderingSettings.get();
    // No modo Comanda o cliente pede pelo QR code da comanda, nunca pelo da mesa (spec 021). Sem
    // nenhuma comanda, não há o que usar: diz o motivo (validação B1.6).
    if (settings.tabMode === "CARD") return err(cardModeError(settings));
    return settings.acceptingQrOrders ? ok(undefined) : err("ORDERING_PAUSED");
  });
  if (!paused.ok) return paused;
  return openQrAccess(deps, table.restaurantId, { tableId: table.tableId, cardId: null }, input);
}

/**
 * Leitura do QR code da comanda pelo celular (spec 021, US6; research R8): o acesso de 20 minutos
 * da 009, com a comanda no lugar da mesa. Na ordem: código (desconhecido ou trocado, de qualquer
 * restaurante: `CARD_QR_INVALID`), modo Comanda, comanda ativa, chave do QR code.
 */
export async function openCardAccess(
  deps: Deps,
  input: { code: string; previousCookie: string | null; origin: AccessOrigin },
): Promise<Result<{ cookie: string; expiresAt: Date }>> {
  const limit = await countScan(deps, "cardScan", input.code, input.origin.ip);
  if (!limit.allowed) {
    const card = await deps.global.tabCardByQrToken(input.code);
    return keepOpenAccess(deps, input.previousCookie, card && { ...card, tableId: null }, limit);
  }
  const card = await deps.global.tabCardByQrToken(input.code);
  if (!card) return err("CARD_QR_INVALID");
  const open = await deps.tenant(card.restaurantId, async (repos) => {
    const settings = await repos.orderingSettings.get();
    if (settings.tabMode !== "CARD") return err("CARD_MODE_OFF");
    if (!card.active) return err("CARD_QR_INACTIVE");
    return settings.acceptingQrOrders ? ok(undefined) : err("ORDERING_PAUSED");
  });
  if (!open.ok) return open;
  return openQrAccess(deps, card.restaurantId, { tableId: null, cardId: card.cardId }, input);
}

/**
 * Conta a leitura no código (pelo hash: a tabela é global) e no IP, numa ida ao banco (spec 028,
 * FR-001 a FR-004). Vale entre as instâncias.
 */
const countScan = (deps: Deps, limit: ScanLimitName, code: string, ip: string | null) =>
  deps.attempts.consumeAll(scanLimitEntries(limit, deps.tokens.hash(code), ip));

/**
 * Leitura acima do limite (spec 028, US2-1): o celular que ainda tem um acesso aberto desta mesa ou
 * comanda volta ao cardápio com ele; os outros ouvem quanto esperar. Nada é aberto nem encerrado.
 */
async function keepOpenAccess(
  deps: Deps,
  cookie: string | null,
  owner: { restaurantId: string; tableId: string | null; cardId: string | null } | null,
  limit: { retryAfterSeconds: number },
): Promise<Result<{ cookie: string; expiresAt: Date }>> {
  const refused = err("SCAN_LIMIT", undefined, { retryAfterSeconds: limit.retryAfterSeconds });
  if (!cookie || !owner) return refused;
  const found = await deps.global.menuAccessByTokenHash(deps.tokens.hash(cookie));
  if (!found || found.kind !== "QR" || found.restaurantId !== owner.restaurantId) return refused;
  const kept = await deps.tenant(owner.restaurantId, async (repos) => {
    const a = await repos.menuAccesses.get(found.menuAccessId);
    const mine = a && a.tableId === owner.tableId && a.cardId === owner.cardId;
    return mine && isAccessOpen(a, deps.clock.now()) ? ok(a.expiresAt!) : refused;
  });
  return kept.ok ? ok({ cookie, expiresAt: kept.value }) : refused;
}

/** Encerra o acesso anterior deste celular e abre o de 20 minutos, da mesa ou da comanda. */
async function openQrAccess(
  deps: Deps,
  restaurantId: string,
  owner: { tableId: string | null; cardId: string | null },
  input: { previousCookie: string | null; origin: AccessOrigin },
): Promise<Result<{ cookie: string; expiresAt: Date }>> {
  await endPrevious(deps, input.previousCookie);
  const now = deps.clock.now();
  const expiresAt = accessExpiresAt(now);
  const { token, hash } = deps.tokens.create();
  return deps.tenant(restaurantId, async (repos) => {
    await repos.menuAccesses.insert({
      id: deps.ids.next(),
      ...owner,
      tokenHash: hash,
      kind: "QR",
      openedAt: now,
      expiresAt,
      endedAt: null,
      ip: input.origin.ip?.slice(0, 64) ?? null,
      userAgent: input.origin.userAgent?.slice(0, 300) ?? null,
    });
    return ok({ cookie: token, expiresAt });
  });
}

/**
 * Cookies do cardápio: o do celular (QR code) e o do tablet da mesa (spec 016). Um texto só é o
 * cookie do QR code, como antes da 016.
 */
export type MenuCookies = string | null | { qr: string | null; tablet: string | null };

/** Com os dois cookies vale o do tablet (spec 016, R2): ler um QR code no tablet não o tira da mesa. */
export const pickMenuCookie = (c: MenuCookies): string | null =>
  c === null || typeof c === "string" ? c : (c.tablet ?? c.qr);

/** Restaurante, acesso e tipo do cookie, ou `ACCESS_EXPIRED`. */
export async function accessFromCookie(
  deps: Deps,
  cookies: MenuCookies,
): Promise<Result<{ restaurantId: string; menuAccessId: string; kind: MenuAccessKind }>> {
  const cookie = pickMenuCookie(cookies);
  if (!cookie) return err("ACCESS_EXPIRED");
  const found = await deps.global.menuAccessByTokenHash(deps.tokens.hash(cookie));
  return found ? ok(found) : err("ACCESS_EXPIRED");
}

/**
 * Por que este acesso não abre mais o cardápio (ou não envia mais), na ordem da spec 016: tablet
 * liberado ou com link trocado; celular de conta fechada; modo trocado (021); comanda com QR code
 * trocado (021); prazo do QR code, medido por `open` (o envio tem a tolerância da 009). Pela comanda,
 * o celular ouve "comanda" no lugar de "mesa" (spec 021, US6).
 */
export function closedAccessError(
  access: {
    kind: MenuAccessKind;
    endReason: MenuAccessEndReason | null;
    cardId?: string | null;
  } & MenuAccessTimes,
  now: Date,
  open: (access: MenuAccessTimes, now: Date) => boolean,
) {
  if (access.endReason === "RELEASED") return "TABLET_RELEASED" as const;
  if (access.endReason === "LINK_ROTATED") return "TABLET_LINK_INVALID" as const;
  if (access.endReason === "TAB_CLOSED")
    return access.cardId ? ("CARD_TAB_CLOSED" as const) : ("TABLE_TAB_CLOSED" as const);
  if (access.endReason === "MODE_CHANGED") return modeChangedError(access);
  if (access.endReason === "CARD_ROTATED") return "CARD_QR_INVALID" as const;
  if (!open(access, now)) return access.cardId ? ("CARD_QR_EXPIRED" as const) : ("ACCESS_EXPIRED" as const);
  return null;
}

/**
 * Celular com o cardápio aberto quando o modo de conta mudou (spec 021, US1-4): pelo QR code da mesa,
 * o restaurante agora usa comandas; pelo da comanda, voltou a usar a conta por mesa.
 */
export const modeChangedError = (access: { cardId?: string | null }) =>
  access.cardId ? ("CARD_MODE_OFF" as const) : ("CARD_MODE" as const);

/**
 * O celular pelo QR code da mesa no modo Comanda: "use a sua comanda" ou, sem nenhuma comanda no
 * restaurante, que ainda não há comandas (validação B1.6).
 */
export const cardModeError = (settings: { noCards?: true }) =>
  settings.noCards ? ("NO_CARDS_CUSTOMER" as const) : ("CARD_MODE" as const);

/**
 * Dentro da transação do restaurante: acesso, dono e chave, na ordem das conferências. O dono é a
 * mesa (QR code da mesa e tablet) ou a comanda (QR code da comanda, spec 021); o banco garante um
 * dos dois (`menu_accesses_owner`).
 */
export async function loadAccess(repos: Repos, menuAccessId: string, opts?: { lockOrders?: boolean }) {
  const access = await repos.menuAccesses.get(menuAccessId, opts);
  if (!access) return err("ACCESS_EXPIRED");
  const table = await (access.tableId ? repos.tables.get(access.tableId) : null);
  const card = await (access.cardId ? repos.tabCards.get(access.cardId) : null);
  // Acesso sem a mesa ou a comanda dele: o banco não deixa (menu_accesses_owner e as chaves), mas o
  // cardápio não abre sem saber de quem é a conta.
  if (!table && !card) return err("ACCESS_EXPIRED");
  const settings = await repos.orderingSettings.get();
  return ok({ access, table, card, settings });
}

/** A mesa ou a comanda do acesso foi inativada e não recebe pedidos (spec 009; spec 021, US6-5). */
export function inactiveOwnerError(owner: {
  table: { active: boolean } | null;
  card: { active: boolean } | null;
}) {
  if (owner.table && !owner.table.active) return "TABLE_INACTIVE" as const;
  if (owner.card && !owner.card.active) return "CARD_QR_INACTIVE" as const;
  return null;
}

export type BindTabletResult =
  | { kind: "INVALID" }
  | { kind: "IN_USE" }
  | { kind: "BOUND"; cookie: string }
  | { kind: "LIMITED"; retryAfterSeconds: number };

/**
 * `GET /t/{token}` (spec 016, R2, R3): liga este aparelho como o tablet da mesa. O mesmo aparelho
 * de novo (cookie do tablet aberto desta mesa) continua com o mesmo cookie. Mesa inativa e chave
 * desligada não impedem ligar: o tablet mostra a mensagem da mesa.
 */
export async function bindTablet(
  deps: Deps,
  input: { tabletToken: string; cookie: string | null; origin: AccessOrigin },
): Promise<BindTabletResult> {
  // Spec 028: conta antes de tudo; acima do limite, só o tablet já ligado a esta mesa continua.
  const limit = await countScan(deps, "tabletLink", input.tabletToken, input.origin.ip);
  const table = input.tabletToken ? await deps.global.tableByTabletToken(input.tabletToken) : null;
  if (!table)
    return limit.allowed
      ? { kind: "INVALID" }
      : { kind: "LIMITED", retryAfterSeconds: limit.retryAfterSeconds };

  if (input.cookie) {
    const mine = await deps.global.menuAccessByTokenHash(deps.tokens.hash(input.cookie));
    if (mine?.kind === "TABLET" && mine.restaurantId === table.restaurantId) {
      const same = await deps.tenant(table.restaurantId, async (repos) => {
        const a = await repos.menuAccesses.get(mine.menuAccessId);
        return ok(a !== null && a.tableId === table.tableId && a.endedAt === null);
      });
      if (same.ok && same.value) return { kind: "BOUND", cookie: input.cookie };
    }
  }
  if (!limit.allowed) return { kind: "LIMITED", retryAfterSeconds: limit.retryAfterSeconds };

  const { token, hash } = deps.tokens.create();
  const bound = await deps.tenant(table.restaurantId, async (repos) => {
    const inserted = await repos.menuAccesses.insertTablet({
      id: deps.ids.next(),
      tableId: table.tableId,
      tokenHash: hash,
      openedAt: deps.clock.now(),
      ip: input.origin.ip?.slice(0, 64) ?? null,
      userAgent: input.origin.userAgent?.slice(0, 300) ?? null,
    });
    if (inserted)
      await recordTablet(repos, table.tableId, "bound", {
        userId: null,
        origin: { channel: "web", ip: input.origin.ip, userAgent: input.origin.userAgent },
      });
    return ok(inserted);
  });
  return bound.ok && bound.value ? { kind: "BOUND", cookie: token } : { kind: "IN_USE" };
}

/** O que o tablet sabe pelo sinal (spec 016, R5). */
export type TabletState =
  "OK" | "TABLE_INACTIVE" | "ORDERING_PAUSED" | "NO_CARDS" | "RELEASED" | "LINK_ROTATED";
export type TabletStatusView = { state: TabletState; tableName: string; tabId: string | null; stamp: string };

/**
 * `GET /api/cardapio/tablet` (spec 016, R5): situação do tablet, a conta aberta da mesa e um `stamp`
 * que muda quando algo que o tablet mostra mudou. É também o sinal de vida (`last_seen_at`, no
 * máximo uma gravação por minuto). `null`: o cookie não é de um tablet.
 *
 * Uma consulta só dentro da transação (`tabletCheck`): 60 tablets checam a cada 10 s, e com uma
 * consulta por tabela as checagens esperavam umas pelas outras no pool (validação da 021).
 */
export async function tabletStatus(deps: Deps, cookie: string | null): Promise<TabletStatusView | null> {
  if (!cookie) return null;
  const found = await deps.global.menuAccessByTokenHash(deps.tokens.hash(cookie));
  if (!found || found.kind !== "TABLET") return null;
  const r = await deps.tenant(found.restaurantId, async (repos) => {
    const check = await repos.menuAccesses.tabletCheck(found.menuAccessId, deps.clock.now());
    return check ? ok(check) : err("ACCESS_EXPIRED");
  });
  if (!r.ok) return null;
  const c = r.value;
  const state: TabletState =
    c.endReason === "RELEASED"
      ? "RELEASED"
      : c.endReason === "LINK_ROTATED"
        ? "LINK_ROTATED"
        : !c.tableActive
          ? "TABLE_INACTIVE"
          : !c.acceptingQrOrders
            ? "ORDERING_PAUSED"
            : c.noCards
              ? "NO_CARDS"
              : "OK";
  return { state, tableName: c.tableName, tabId: c.tabId, stamp: c.stamp };
}

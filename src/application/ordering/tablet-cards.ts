import { z } from "zod";
import type { Deps, Repos } from "../ports";
import { accessFromCookie, closedAccessError, loadAccess, type MenuCookies } from "./menu-access";
import { accessOrderView, type AccessOrderView } from "./menu";
import { findCard, usableCard } from "./tab-cards";
import { cardLabel } from "@/domain/ordering/tab-card";
import { isAccessOpen } from "@/domain/ordering/menu-access";
import { err, ok, type Result } from "@/domain/shared/result";

/**
 * O tablet da mesa no modo Comanda (spec 021, US5; research R9): a leitura da comanda antes do envio
 * ("Enviar para a Comanda 045?") e os pedidos dela em "Pedidos enviados". Só o código lido pela
 * câmera: com o número digitado, qualquer um pediria (ou veria os pedidos) na comanda de outra
 * pessoa. O código fica só na memória da tela, e cada envio lê a comanda de novo.
 */

const cardRead = z.strictObject({ code: z.string().min(1).max(100) });

/**
 * O tablet ligado (não o celular), no modo Comanda, e o código lido. Nada é gravado.
 */
async function tabletRead<T>(
  deps: Deps,
  cookie: MenuCookies,
  raw: unknown,
  read: (
    repos: Repos,
    code: string,
    open: { tableActive: boolean; accepting: boolean },
  ) => Promise<Result<T>>,
): Promise<Result<T>> {
  const input = cardRead.safeParse(raw);
  if (!input.success) return err("VALIDATION");
  const found = await accessFromCookie(deps, cookie);
  // O cookie do celular nunca lê comanda pelo tablet.
  if (!found.ok || found.value.kind !== "TABLET") return err("ACCESS_EXPIRED");
  return deps.tenant(found.value.restaurantId, async (repos) => {
    const loaded = await loadAccess(repos, found.value.menuAccessId);
    if (!loaded.ok) return loaded;
    const { access, settings } = loaded.value;
    const closed = closedAccessError(access, deps.clock.now(), isAccessOpen);
    if (closed) return err(closed);
    // A tela é de antes da troca para "Conta por mesa": atualiza e segue o modo novo.
    if (settings.tabMode !== "CARD") return err("TAB_MODE_CHANGED");
    // O tablet é sempre de uma mesa (menu_accesses_owner).
    const tableActive = loaded.value.table!.active;
    return read(repos, input.data.code, { tableActive, accepting: settings.acceptingQrOrders });
  });
}

/**
 * Depois da leitura, antes de enviar: "Enviar para a Comanda 045?" (US5-3). As recusas do envio, na
 * ordem dele: mesa inativa, pedidos pausados, comanda inválida ou inativa.
 */
export function peekTabletCard(
  deps: Deps,
  cookie: MenuCookies,
  raw: unknown,
): Promise<Result<{ label: string }>> {
  return tabletRead(deps, cookie, raw, async (repos, code, open) => {
    if (!open.tableActive) return err("TABLE_INACTIVE");
    if (!open.accepting) return err("ORDERING_PAUSED");
    const card = await usableCard(repos, { code });
    return card.ok ? ok({ label: cardLabel(card.value.number) }) : card;
  });
}

/**
 * "Pedidos enviados" no modo Comanda (clarify Q1): os pedidos da conta aberta da comanda lida, de
 * todos os canais, mais novo primeiro. Sem conta aberta, nenhum; a comanda inativa ainda mostra os
 * da conta que tem.
 */
export function listTabletCardOrders(
  deps: Deps,
  cookie: MenuCookies,
  raw: unknown,
): Promise<Result<{ label: string; orders: AccessOrderView[] }>> {
  return tabletRead(deps, cookie, raw, async (repos, code) => {
    const card = await findCard(repos, { code });
    if (!card.ok) return card;
    const tab = card.value.openTab;
    const orders = await (tab ? repos.orders.listForTab(tab.id) : []);
    return ok({ label: cardLabel(card.value.number), orders: orders.reverse().map(accessOrderView) });
  });
}

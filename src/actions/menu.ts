"use server";

import { serverDeps } from "@/infra/server";
import { submitOrder } from "@/application/ordering/submit-order";
import { listTabletCardOrders, peekTabletCard } from "@/application/ordering/tablet-cards";
import type { AccessOrderView } from "@/application/ordering/menu";
import { menuCookies } from "./_menu-cookies";
import { toState, type ActionResult } from "./_session";
import type { SubmitOrderResult } from "@/application/ordering/submit-order";

/** Ações do cardápio público (spec 009, contracts/public-routes.md). O acesso vem só do cookie. */

export async function submitOrderAction(input: unknown): Promise<ActionResult<SubmitOrderResult>> {
  return toState(await submitOrder(serverDeps(), await menuCookies(), input));
}

/** Tablet no modo Comanda (spec 021, US5): "Enviar para a Comanda 045?" depois da leitura. */
export async function peekTabletCardAction(input: unknown): Promise<ActionResult<{ label: string }>> {
  return toState(await peekTabletCard(serverDeps(), await menuCookies(), input));
}

/** Tablet no modo Comanda (spec 021, US5): "Pedidos enviados" da comanda lida. */
export async function listTabletCardOrdersAction(
  input: unknown,
): Promise<ActionResult<{ label: string; orders: AccessOrderView[] }>> {
  return toState(await listTabletCardOrders(serverDeps(), await menuCookies(), input));
}

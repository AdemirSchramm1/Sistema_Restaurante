import type { Deps, StampParts } from "./ports";
import type { RequestContext } from "./context";
import { can, type Action } from "@/domain/access/permissions";
import { LATE_MINUTES } from "@/domain/ordering/order";
import { err, ok, type Result } from "@/domain/shared/result";
import { isId } from "./form-input";

/** Telas que se atualizam sozinhas e perguntam antes (spec 020, US4). */
export const STAMPED_SCREENS = ["cozinha", "garcom", "lancar", "caixa", "conta"] as const;
export type StampedScreen = (typeof STAMPED_SCREENS)[number];

export const isStampedScreen = (v: string): v is StampedScreen =>
  (STAMPED_SCREENS as readonly string[]).includes(v);

/** A mesma ação que abre a tela. */
const ACTION: Record<StampedScreen, Action> = {
  cozinha: "order.kitchen",
  garcom: "order.deliver",
  lancar: "order.place",
  caixa: "tab.read",
  conta: "tab.read",
};

/**
 * "Mudou algo na tela?" (spec 020, FR-006): um texto curto que muda quando muda o que a tela mostra.
 * Uma transação com uma consulta. Sem registro de tentativa negada: a pergunta roda a cada 5 ou
 * 10 s, e a tela que ela atualiza já registra a negada quando abre.
 */
export async function screenStamp(
  deps: Deps,
  ctx: RequestContext,
  screen: StampedScreen,
  id?: string,
): Promise<Result<string>> {
  if (!can(ctx.roles, ACTION[screen])) return err("FORBIDDEN");
  let parts: StampParts;
  if (screen === "conta") {
    if (!id || !isId(id)) return err("NOT_FOUND");
    parts = { kind: "tab", tabId: id };
  } else if (screen === "cozinha")
    parts = { kind: "kitchen", lateBefore: new Date(deps.clock.now().getTime() - LATE_MINUTES * 60_000) };
  else if (screen === "garcom") parts = { kind: "ready" };
  else if (screen === "lancar") parts = { kind: "staff" };
  else parts = { kind: "cash" };
  return deps.tenant(ctx.restaurantId, async (repos) => {
    const stamp = await repos.stamps.read(parts);
    return stamp === null ? err("NOT_FOUND") : ok(stamp);
  });
}

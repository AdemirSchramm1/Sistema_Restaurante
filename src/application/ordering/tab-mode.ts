import type { Deps } from "../ports";
import type { RequestContext } from "../context";
import { authorize, auditStamp } from "../shared";
import { can } from "@/domain/access/permissions";
import { TAB_MODES, checkModeChange, type TabMode } from "@/domain/ordering/tab-mode";
import { err, ok, type Result } from "@/domain/shared/result";

/** Modo de conta do restaurante (spec 021, US1): "Conta por mesa" ou "Comanda". */

const ENTITY = "restaurant";

const isTabMode = (v: unknown): v is TabMode => TAB_MODES.includes(v as TabMode);

/** O modo de agora, para quem vê pedidos ou contas. */
export async function getTabMode(
  deps: Deps,
  ctx: RequestContext,
): Promise<Result<{ mode: TabMode; version: number }>> {
  const allowed = await authorize(deps, ctx, can(ctx.roles, "tab.read") ? "tab.read" : "order.read", ENTITY);
  if (!allowed.ok) return allowed;
  return deps.tenant(ctx.restaurantId, async (repos) => {
    const s = await repos.orderingSettings.get();
    return ok({ mode: s.tabMode, version: s.version });
  });
}

/**
 * Troca o modo (só o gerente), recusada com qualquer conta aberta, de mesa ou de comanda. A linha do
 * restaurante fica travada até o fim: o pedido em andamento termina antes (e a troca vê a conta
 * dele), e o próximo espera e segue o modo novo (research R4). Os acessos de celular abertos acabam
 * (`MODE_CHANGED`); os tablets continuam ligados.
 */
export async function setTabMode(
  deps: Deps,
  ctx: RequestContext,
  input: { mode: unknown; version: number },
): Promise<Result<void>> {
  const allowed = await authorize(deps, ctx, "tab.mode", ENTITY, ctx.restaurantId);
  if (!allowed.ok) return allowed;
  if (!isTabMode(input.mode)) return err("VALIDATION", "mode");
  const mode = input.mode;
  return deps.tenant(ctx.restaurantId, async (repos) => {
    const current = await repos.orderingSettings.lockTabMode();
    const change = checkModeChange(current.tabMode, mode, await repos.tabs.countOpen());
    if (!change.ok) return change;
    const audit = auditStamp(deps, ctx);
    const saved = await repos.orderingSettings.setTabMode(mode, input.version, audit);
    if (!saved.ok) return saved;
    await repos.menuAccesses.endOpenQr(audit.at, "MODE_CHANGED");
    await repos.audit.record({
      entity: ENTITY,
      entityId: ctx.restaurantId,
      action: "UPDATE",
      changes: { tabMode: [current.tabMode, mode] },
      userId: ctx.userId,
      origin: ctx.origin,
    });
    return ok(undefined);
  });
}

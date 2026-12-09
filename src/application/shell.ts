import type { Deps } from "./ports";
import type { RequestContext } from "./context";
import { can } from "@/domain/access/permissions";
import { err, ok, type Result } from "@/domain/shared/result";
import { businessDay } from "@/domain/ordering/business-day";
import { weekStartOf } from "@/domain/audit/week";

/**
 * O que o casco de toda tela da equipe mostra: nome do restaurante, número do Repor, itens com saldo
 * negativo e, para o gerente, as semanas com exceção da operação pequena para revisar (spec 019, US3).
 */
export type ShellInfo = {
  restaurantName: string;
  reorderCount: number | null;
  /** Itens com saldo negativo (spec 011, FR-007): o aviso aparece em toda tela, não só na do item. */
  negativeCount: number | null;
  pendingReviewWeeks: string[] | null;
  /** Só no modo Comanda (spec 021): o menu do gerente ganha Comandas. Na mesma consulta. */
  tabMode?: "CARD";
  /**
   * Modo Comanda sem nenhuma comanda criada (revisão da 021): o restaurante novo nasce assim, e sem
   * comanda nenhum pedido entra. Para quem cria comandas (gerente) e para quem lança pedido (caixa e
   * garçom, validação B1.6), que fica sem saber por que o pedido não entra.
   */
  noCards?: true;
};

/**
 * Cabeçalho da tela numa consulta só (spec 012, R5; spec 020, FR-003). Quem não vê o estoque não
 * conta o Repor (nem gera tentativa negada a cada tela). A semana atual sai no domínio, pelo fuso do
 * restaurante que vem na mesma consulta.
 */
export async function getShellInfo(deps: Deps, ctx: RequestContext): Promise<Result<ShellInfo>> {
  const stock = can(ctx.roles, "catalog.read");
  const reviews = can(ctx.roles, "audit.read");
  const cards = can(ctx.roles, "card.manage") || can(ctx.roles, "order.place");
  return deps.tenant(ctx.restaurantId, async (repos) => {
    const row = await repos.shell.read({ stock, reviews, cards });
    if (!row) return err("NOT_FOUND");
    const thisWeek = weekStartOf(businessDay(deps.clock.now(), row.timezone));
    return ok({
      restaurantName: row.name,
      reorderCount: row.reorderCount,
      negativeCount: row.negativeCount,
      pendingReviewWeeks: row.unreviewedWeeks?.filter((w) => w < thisWeek) ?? null,
      ...(row.tabMode === "CARD" && { tabMode: row.tabMode }),
      ...(row.noCards && { noCards: true as const }),
    });
  });
}

import type { Deps, Repos } from "../ports";
import type { RequestContext } from "../context";
import { writeMovements, type MovementToWrite } from "./movements";
import { consumptionFor } from "../ordering/order-consumption";
import { planCancelledSale, planSale } from "@/domain/inventory/movement";
import { reasonByCode } from "@/domain/inventory/movement-reasons";
import { ok, type Result } from "@/domain/shared/result";

/**
 * Baixa automática pelo pedido (spec 011, US4; entrega a 005 do roadmap). Roda dentro da transação
 * de quem muda a situação do pedido: se algo falhar, nem a baixa nem a mudança ficam.
 */

/**
 * "Começar preparo": uma saída por venda por item do consumo do pedido (010), pelo custo médio do
 * momento, com o pedido de referência. Trava os itens em ordem de id (duas baixas ao mesmo tempo
 * não se travam). O que arredonda para zero na precisão do livro não sai.
 */
export async function recordOrderSale(
  deps: Deps,
  ctx: RequestContext,
  repos: Repos,
  orderId: string,
): Promise<Result<{ movementIds: string[] }>> {
  const used = await consumptionFor(repos, orderId);
  if (!used.ok) return used;
  // Spec 020, FR-001: trava todos os itens de uma vez (em ordem de id) e grava em lote.
  const locked = await repos.movements.lockItems([...used.value.keys()].sort());
  const list: MovementToWrite[] = [];
  for (const [itemId, item] of [...locked].sort(([a], [b]) => a.localeCompare(b))) {
    const plan = planSale(item, used.value.get(itemId)!);
    // A venda só recusa quantidade que arredonda para zero na precisão do livro: essa não sai.
    if (!plan.ok) continue;
    list.push({
      base: {
        type: "SALE_RECIPE",
        itemId,
        orderId,
        reasonId: null,
        notes: null,
        occurredAt: deps.clock.now(),
        reversesId: null,
        approvedBy: null,
        idempotencyKey: null,
      },
      plan: plan.value,
    });
  }
  return ok({ movementIds: await writeMovements(deps, ctx, repos, list) });
}

/**
 * Pedido cancelado depois do preparo (spec 011, US5): estorna cada venda do pedido e, se os
 * ingredientes foram usados, lança a mesma saída como perda "Pedido cancelado" (mesmo item,
 * quantidade e custo). Nada é editado nem apagado; a perda não é barrada por saldo.
 */
export async function reverseOrderSale(
  deps: Deps,
  ctx: RequestContext,
  repos: Repos,
  orderId: string,
  ingredientsUsed: boolean,
): Promise<string[]> {
  const reasons = {
    reversal: reasonByCode("REVERSAL", "ORDER_CANCELLED"),
    loss: reasonByCode("LOSS", "ORDER_CANCELLED"),
  };
  const sales = (await repos.movements.salesForOrder(orderId)).sort((a, b) =>
    a.itemId.localeCompare(b.itemId),
  );
  // Spec 020, FR-001: trava os itens das vendas de uma vez (em ordem de id) e grava em lote.
  const locked = await repos.movements.lockItems([...new Set(sales.map((x) => x.itemId))]);
  const list: MovementToWrite[] = [];
  const at = deps.clock.now();
  for (const sale of sales) {
    // A venda aponta para um item que existe (chave estrangeira).
    const item = locked.get(sale.itemId)!;
    const plan = planCancelledSale({ type: "SALE_RECIPE", ...sale }, item, ingredientsUsed, reasons);
    // Tipo e motivos são fixos aqui: a única recusa é venda já estornada, que fica como está.
    if (!plan.ok) continue;
    const common = { itemId: item.id, orderId, notes: null, approvedBy: null, idempotencyKey: null };
    list.push({
      base: {
        ...common,
        type: "REVERSAL",
        reasonId: reasons.reversal!.id,
        occurredAt: at,
        reversesId: sale.id,
      },
      plan: plan.value.reversal,
    });
    if (plan.value.loss)
      list.push({
        base: { ...common, type: "LOSS", reasonId: reasons.loss!.id, occurredAt: at, reversesId: null },
        plan: plan.value.loss,
      });
    // Outra venda do mesmo item vê o saldo depois destas linhas, como quando cada uma travava o item.
    const moved = plan.value.reversal.quantity.add(plan.value.loss?.quantity ?? 0);
    locked.set(item.id, { ...item, balance: item.balance.add(moved) });
  }
  return writeMovements(deps, ctx, repos, list);
}

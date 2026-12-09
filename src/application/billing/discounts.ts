import type { Deps, Repos } from "../ports";
import type { RequestContext } from "../context";
import { authorize, auditStamp } from "../shared";
import { isId } from "../form-input";
import { TAB_ENTITY, currentTotals } from "./tabs";
import type { TabDiscountRule, TabRecord } from "./ports";
import { can } from "@/domain/access/permissions";
import { checkReopenReason, type TabTotals } from "@/domain/billing/tab";
import {
  checkCashierLimit,
  checkCourtesyQuantity,
  checkDiscount,
  checkDiscountFits,
  courtesyAmount,
  type DiscountKind,
} from "@/domain/billing/discount";
import type { Decimal } from "@/domain/shared/decimal";
import { err, ok, type Result } from "@/domain/shared/result";

/**
 * Desconto da conta e cortesia por linha (spec 024). Gerente e caixa (`tab.discount`); o caixa até o
 * limite do restaurante, o gerente sem limite (`tab.discount_any`). Tudo na conta travada, com a
 * versão que a tela viu, como tirar a taxa (spec 011, US1-8).
 */

type Locked = { tab: TabRecord };

/** Autoriza, trava a conta e confere se está aberta e na versão da tela. */
async function withOpenTab<T>(
  deps: Deps,
  ctx: RequestContext,
  input: { tabId: string; version: number },
  run: (repos: Repos, locked: Locked) => Promise<Result<T>>,
): Promise<Result<T>> {
  if (!isId(input.tabId)) return err("NOT_FOUND");
  const allowed = await authorize(deps, ctx, "tab.discount", TAB_ENTITY, input.tabId);
  if (!allowed.ok) return allowed;
  return deps.tenant(ctx.restaurantId, async (repos) => {
    const tab = await repos.tabs.lock(input.tabId);
    if (!tab) return err("NOT_FOUND");
    if (tab.status !== "OPEN") return err("TAB_CLOSED");
    if (tab.version !== input.version) return err("STALE_RECORD");
    return run(repos, { tab });
  });
}

/**
 * O que vale para dar (cortesia ou desconto): o caixa dentro do limite (US3-2) e o já pago nunca
 * acima do novo total (casos-limite).
 */
async function checkReduction(repos: Repos, ctx: RequestContext, after: TabTotals): Promise<Result<void>> {
  if (!can(ctx.roles, "tab.discount_any")) {
    const { cashierDiscountLimit } = await repos.billingSettings.get();
    const limit = checkCashierLimit({
      subtotal: after.subtotal,
      courtesy: after.courtesy,
      discount: after.discount,
      limit: cashierDiscountLimit,
    });
    if (!limit.ok) return limit;
  }
  if (after.remaining.isNegative())
    return err("PAID_ABOVE_TOTAL", undefined, { paid: after.paid.toFixed(2), total: after.total.toFixed(2) });
  return ok(undefined);
}

const ruleJson = (r: TabDiscountRule | null) =>
  r ? { kind: r.kind, value: r.value.toFixed(2), reason: r.reason } : null;

/** Cortesia de `quantity` unidades da linha `line` do pedido `orderId` (US1). */
export async function giveCourtesy(
  deps: Deps,
  ctx: RequestContext,
  input: { tabId: string; orderId: string; line: number; quantity: number; reason: string; version: number },
): Promise<Result<{ courtesyId: string }>> {
  if (!isId(input.orderId)) return err("NOT_FOUND");
  return withOpenTab(deps, ctx, input, async (repos, { tab }) => {
    const reason = checkReopenReason(input.reason);
    if (!reason.ok) return reason;
    const line = await repos.tabs.courtesyLine(tab.id, input.orderId, input.line);
    if (!line) return err("NOT_FOUND");
    if (line.orderStatus === "CANCELLED") return err("ORDER_CANCELLED");
    const quantity = checkCourtesyQuantity(input.quantity, line.quantity);
    if (!quantity.ok) return quantity;
    const amount = courtesyAmount(line.unitPrice, quantity.value);
    const { courtesies, totals } = await currentTotals(repos, tab, { extraCourtesy: amount });
    if (courtesies.some((c) => c.orderId === input.orderId && c.line === input.line))
      return err("COURTESY_EXISTS");
    const allowed = await checkReduction(repos, ctx, totals);
    if (!allowed.ok) return allowed;

    const audit = auditStamp(deps, ctx);
    const id = deps.ids.next();
    const inserted = await repos.tabs.insertCourtesy(
      { id, tabId: tab.id, orderLineId: line.id, quantity: quantity.value, reason: reason.value },
      audit,
    );
    if (!inserted.ok) return inserted;
    await repos.tabs.touch(tab.id, audit);
    const given = { orderId: input.orderId, line: input.line, quantity: quantity.value, amount: amount.toFixed(2) };
    await repos.tabs.addEvent({
      id: deps.ids.next(),
      tabId: tab.id,
      kind: "COURTESY_GIVEN",
      reason: reason.value,
      details: { product: line.productName, quantity: quantity.value, amount: amount.toFixed(2) },
      userId: ctx.userId,
      at: audit.at,
    });
    await repos.audit.record({
      entity: TAB_ENTITY,
      entityId: tab.id,
      action: "UPDATE",
      changes: { courtesy: [null, given] },
      userId: ctx.userId,
      origin: ctx.origin,
    });
    return ok({ courtesyId: id });
  });
}

/** Tira a cortesia (US1-3): sempre pode, a conta só sobe. */
export async function removeCourtesy(
  deps: Deps,
  ctx: RequestContext,
  input: { tabId: string; courtesyId: string; version: number },
): Promise<Result<void>> {
  return withOpenTab(deps, ctx, input, async (repos, { tab }) => {
    const courtesy = (await repos.tabs.courtesies(tab.id)).find((c) => c.id === input.courtesyId);
    if (!courtesy) return err("NOT_FOUND");
    const audit = auditStamp(deps, ctx);
    await repos.tabs.removeCourtesy(tab.id, courtesy.id, audit);
    await repos.tabs.touch(tab.id, audit);
    const line = await repos.tabs.courtesyLine(tab.id, courtesy.orderId, courtesy.line);
    await repos.tabs.addEvent({
      id: deps.ids.next(),
      tabId: tab.id,
      kind: "COURTESY_REMOVED",
      details: {
        product: line!.productName,
        quantity: courtesy.quantity,
        amount: courtesy.amount.toFixed(2),
      },
      userId: ctx.userId,
      at: audit.at,
    });
    const removed = {
      orderId: courtesy.orderId,
      line: courtesy.line,
      quantity: courtesy.quantity,
      amount: courtesy.amount.toFixed(2),
    };
    await repos.audit.record({
      entity: TAB_ENTITY,
      entityId: tab.id,
      action: "UPDATE",
      changes: { courtesy: [removed, null] },
      userId: ctx.userId,
      origin: ctx.origin,
    });
    return ok(undefined);
  });
}

/** Dá ou troca o desconto da conta, em R$ ou % (US2). */
export async function setDiscount(
  deps: Deps,
  ctx: RequestContext,
  input: { tabId: string; kind: DiscountKind; value: Decimal; reason: string; version: number },
): Promise<Result<void>> {
  return withOpenTab(deps, ctx, input, async (repos, { tab }) => {
    const discount = checkDiscount({ kind: input.kind, value: input.value });
    if (!discount.ok) return discount;
    const reason = checkReopenReason(input.reason);
    if (!reason.ok) return reason;
    const rule = { ...discount.value, reason: reason.value };
    const { totals } = await currentTotals(repos, tab, { discount: rule });
    const fits = checkDiscountFits(totals.subtotal.minus(totals.courtesy), rule);
    if (!fits.ok) return fits;
    const allowed = await checkReduction(repos, ctx, totals);
    if (!allowed.ok) return allowed;

    const audit = auditStamp(deps, ctx);
    await repos.tabs.setDiscount(tab.id, rule, audit);
    await repos.tabs.addEvent({
      id: deps.ids.next(),
      tabId: tab.id,
      kind: "DISCOUNT_SET",
      reason: rule.reason,
      details: { kind: rule.kind, value: rule.value.toFixed(2), amount: totals.discount.toFixed(2) },
      userId: ctx.userId,
      at: audit.at,
    });
    await repos.audit.record({
      entity: TAB_ENTITY,
      entityId: tab.id,
      action: "UPDATE",
      changes: { discount: [ruleJson(tab.discount), ruleJson(rule)] },
      userId: ctx.userId,
      origin: ctx.origin,
    });
    return ok(undefined);
  });
}

/** Tira o desconto da conta (US2-2). */
export async function removeDiscount(
  deps: Deps,
  ctx: RequestContext,
  input: { tabId: string; version: number },
): Promise<Result<void>> {
  return withOpenTab(deps, ctx, input, async (repos, { tab }) => {
    if (!tab.discount) return err("NO_DISCOUNT");
    const audit = auditStamp(deps, ctx);
    await repos.tabs.setDiscount(tab.id, null, audit);
    await repos.tabs.addEvent({
      id: deps.ids.next(),
      tabId: tab.id,
      kind: "DISCOUNT_REMOVED",
      details: { kind: tab.discount.kind, value: tab.discount.value.toFixed(2) },
      userId: ctx.userId,
      at: audit.at,
    });
    await repos.audit.record({
      entity: TAB_ENTITY,
      entityId: tab.id,
      action: "UPDATE",
      changes: { discount: [ruleJson(tab.discount), null] },
      userId: ctx.userId,
      origin: ctx.origin,
    });
    return ok(undefined);
  });
}

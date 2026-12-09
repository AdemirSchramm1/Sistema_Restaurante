import type { Metadata } from "next";
import { requireContext } from "@/actions/_session";
import { serverDeps } from "@/infra/server";
import { listTabs } from "@/application/billing/tabs";
import { businessDay } from "@/domain/ordering/business-day";
import { can } from "@/domain/access/permissions";
import { messageFor } from "@/components/forms/error-messages";
import { TabsReport } from "@/components/billing/tabs-report";
import { NoAccess } from "@/components/layout/no-access";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { Input, Label, Select } from "@/components/ui/input";
import { PageHeader } from "@/components/layout/page-header";
import { firstParam } from "@/lib/search-params";
import { parseCardNumber } from "@/domain/ordering/tab-card";

export const metadata: Metadata = { title: "Contas fechadas" };
export const dynamic = "force-dynamic";

/**
 * Contas fechadas por dia (até 31 dias) e mesa, com o resumo por forma de pagamento (spec 011, US6).
 * No modo Comanda, ou com comanda no período, também pela comanda (spec 021, US4-6).
 */
export default async function Page({ searchParams }: PageProps<"/caixa/contas">) {
  const ctx = await requireContext();
  if (!can(ctx.roles, "tab.history")) return <NoAccess />;
  const sp = await searchParams;
  const deps = serverDeps();
  const settings = await deps.tenant(ctx.restaurantId, async (r) => ({
    ok: true as const,
    value: await r.orderingSettings.get(),
  }));
  const tz = settings.ok ? settings.value.timezone : "America/Sao_Paulo";
  const today = businessDay(deps.clock.now(), tz);
  const from = firstParam(sp.de) ?? today;
  const to = firstParam(sp.ate) ?? today;
  const tableId = firstParam(sp.mesa);
  // Número digitado: "045" acha a 45; o que não é número vira o aviso "Digite o número da comanda".
  const cardText = firstParam(sp.comanda)?.trim() ?? "";
  const cardNumber = cardText ? (parseCardNumber(cardText) ?? Number.NaN) : undefined;

  // As mesas do filtro são as que fecharam conta no período (a conta da comanda não tem mesa).
  const all = await listTabs(deps, ctx, { from, to });
  const tables = all.ok
    ? [
        ...new Map(
          all.value.tabs.flatMap((t) => (t.tableId === null ? [] : [[t.tableId, t.tableName!] as const])),
        ).entries(),
      ].sort((a, b) => a[1].localeCompare(b[1], "pt-BR", { numeric: true }))
    : [];
  const filtered = Boolean(tableId) || cardNumber !== undefined;
  const r = filtered && all.ok ? await listTabs(deps, ctx, { from, to, tableId, cardNumber }) : all;
  const cards =
    (settings.ok && settings.value.tabMode === "CARD") ||
    cardNumber !== undefined ||
    (all.ok && all.value.tabs.some((t) => t.cardNumber !== null));

  return (
    <div className="grid gap-4">
      <PageHeader title="Contas fechadas" back={{ href: "/caixa", label: "Voltar para o caixa" }} />
      <form className="flex flex-wrap items-end gap-3" role="search">
        <div className="grid gap-1">
          <Label htmlFor="de">De</Label>
          <Input id="de" type="date" name="de" defaultValue={from} />
        </div>
        <div className="grid gap-1">
          <Label htmlFor="ate">Até</Label>
          <Input id="ate" type="date" name="ate" defaultValue={to} />
        </div>
        <div className="grid gap-1">
          <Label htmlFor="mesa">Mesa</Label>
          <Select id="mesa" name="mesa" defaultValue={tableId ?? ""}>
            <option value="">Todas</option>
            {tables.map(([id, name]) => (
              <option key={id} value={id}>
                {`Mesa ${name}`}
              </option>
            ))}
          </Select>
        </div>
        {cards && (
          <div className="grid gap-1">
            <Label htmlFor="comanda">Comanda</Label>
            <Input
              id="comanda"
              name="comanda"
              inputMode="numeric"
              autoComplete="off"
              className="w-28"
              defaultValue={cardText}
            />
          </div>
        )}
        <Button type="submit" variant="outline">
          Filtrar
        </Button>
      </form>
      {!r.ok && <Alert>{messageFor(r.error)}</Alert>}
      {r.ok && (
        <TabsReport
          timezone={tz}
          tabs={r.value.tabs.map((t) => ({
            id: t.id,
            tableName: t.tableName,
            cardNumber: t.cardNumber,
            openedAt: t.openedAt.toISOString(),
            closedAt: t.closedAt.toISOString(),
            closedByName: t.closedByName,
            subtotal: t.subtotal.toFixed(2),
            courtesy: t.courtesy.toFixed(2),
            discount: t.discount.toFixed(2),
            serviceCharge: t.serviceCharge.toFixed(2),
            total: t.total.toFixed(2),
          }))}
          summary={{
            byMethod: r.value.summary.byMethod.map((m) => ({
              method: m.method,
              amount: m.amount.toFixed(2),
            })),
            courtesy: r.value.summary.courtesy.toFixed(2),
            discount: r.value.summary.discount.toFixed(2),
            serviceCharge: r.value.summary.serviceCharge.toFixed(2),
            total: r.value.summary.total.toFixed(2),
          }}
        />
      )}
    </div>
  );
}

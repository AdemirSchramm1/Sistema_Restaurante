import type { Metadata } from "next";
import { requireContext } from "@/actions/_session";
import { serverDeps } from "@/infra/server";
import { listOpenTabs } from "@/application/billing/tabs";
import { getCurrentCashSession } from "@/application/cash/sessions";
import { addCashEntryAction, openCashSessionAction, removeCashEntryAction } from "@/actions/cash";
import { EntriesList } from "@/components/cash/entries-list";
import { SessionBar } from "@/components/cash/session-bar";
import { cashBarView, entryView } from "@/components/cash/view";
import { Card, CardTitle } from "@/components/ui/card";
import { getServiceChargeSettings } from "@/application/billing/settings";
import {
  openCardTabAction,
  setCashierDiscountLimitAction,
  setServiceChargeRateAction,
} from "@/actions/billing";
import { CashierLimitForm } from "@/components/billing/cashier-limit-form";
import { can } from "@/domain/access/permissions";
import { NoOpenTabs, OpenTabLink, OpenTabs, type OpenTabCard } from "@/components/billing/open-tabs";
import { LazyCardDesk } from "@/components/billing/lazy-card-desk";
import { ServiceRateForm } from "@/components/billing/service-charge";
import { AutoRefresh } from "@/components/ordering/auto-refresh";
import { NoAccess } from "@/components/layout/no-access";
import { Alert } from "@/components/ui/alert";
import { PageHeader } from "@/components/layout/page-header";
import { Receipt } from "lucide-react";
import { Link } from "@/components/ui/link";
import { buttonVariants } from "@/components/ui/button";
import { firstParam } from "@/lib/search-params";
import { cardLabel, parseCardNumber } from "@/domain/ordering/tab-card";

export const metadata: Metadata = { title: "Caixa" };
export const dynamic = "force-dynamic";

/** O aviso depois de fechar: a mesa, ou a comanda (spec 021, US4-3), está livre. */
function closedText(table: string | undefined, card: string | undefined): string | null {
  const number = card === undefined ? null : parseCardNumber(card);
  if (number !== null)
    return `Conta da ${cardLabel(number)} fechada. A comanda está livre para o próximo cliente.`;
  return table ? `Conta da Mesa ${table} fechada. A mesa está livre para o próximo cliente.` : null;
}

/**
 * Caixa (spec 011, US1; spec 014, US1 e US3): a situação do caixa no topo, as mesas com conta
 * aberta e as sangrias e reforços do turno. Atualiza sozinho a cada 10 segundos. No modo Comanda
 * (spec 021, US4), o campo Ler comanda e as comandas com conta aberta.
 */
export default async function Page({ searchParams }: PageProps<"/caixa">) {
  const ctx = await requireContext();
  const sp = await searchParams;
  const closed = closedText(firstParam(sp.fechada), firstParam(sp.comanda));
  const deps = serverDeps();
  // As duas leituras são independentes: em paralelo, a tela espera uma ida ao banco a menos.
  const [r, cash, settings] = await Promise.all([
    listOpenTabs(deps, ctx),
    getCurrentCashSession(deps, ctx),
    can(ctx.roles, "tab.settings") ? getServiceChargeSettings(deps, ctx) : null,
  ]);
  if (!r.ok) return <NoAccess />;
  const cardMode = cash.ok && cash.value.tabMode === "CARD";
  const tabs: OpenTabCard[] = r.value.tabs.map((t) => ({
    id: t.id,
    tableName: t.tableName,
    card: t.cardNumber === null ? null : { number: t.cardNumber, tables: t.tables, phone: t.phone },
    openedAt: t.openedAt.toISOString(),
    total: t.total.toFixed(2),
    remaining: t.remaining.toFixed(2),
    pendingOrders: t.pendingOrders,
  }));
  return (
    <div className="grid gap-4">
      <AutoRefresh seconds={10} stamp="caixa" />
      <PageHeader
        title="Caixa"
        description={
          cardMode
            ? "Comandas com conta aberta. A tela se atualiza sozinha."
            : "Mesas com conta aberta. A tela se atualiza sozinha."
        }
        actions={
          can(ctx.roles, "tab.history") && (
            <Link href="/caixa/contas" className={buttonVariants({ variant: "outline", size: "lg" })}>
              <Receipt aria-hidden="true" />
              Contas fechadas
            </Link>
          )
        }
      />
      {cash.ok && (
        <SessionBar
          cash={cashBarView(cash.value)}
          openAction={openCashSessionAction}
          entryAction={addCashEntryAction}
        />
      )}
      {closed && <Alert tone="success">{closed}</Alert>}
      {cardMode ? (
        <LazyCardDesk
          tabs={tabs.map((t) => ({
            id: t.id,
            cardNumber: t.card?.number ?? null,
            link: <OpenTabLink tab={t} serverNow={r.value.serverNow} />,
          }))}
          empty={<NoOpenTabs cards />}
          open={openCardTabAction}
        />
      ) : (
        <OpenTabs serverNow={r.value.serverNow} tabs={tabs} />
      )}
      {cash.ok && cash.value.session && cash.value.canOperate && (
        <Card className="grid gap-3">
          <CardTitle>Sangrias e reforços do turno</CardTitle>
          <EntriesList
            entries={cash.value.session.entries.map(entryView)}
            timezone={cash.value.timezone}
            remove={removeCashEntryAction}
          />
        </Card>
      )}
      {settings?.ok && (
        <details className="rounded-lg border border-border p-4">
          <summary className="cursor-pointer py-2.5 font-medium">Taxa de serviço do restaurante</summary>
          <div className="mt-3">
            <ServiceRateForm
              rate={settings.value.rate?.toString() ?? null}
              version={settings.value.version}
              action={setServiceChargeRateAction}
            />
          </div>
        </details>
      )}
      {settings?.ok && (
        <details className="rounded-lg border border-border p-4">
          <summary className="cursor-pointer py-2.5 font-medium">Desconto máximo do caixa</summary>
          <div className="mt-3">
            <CashierLimitForm
              limit={settings.value.cashierDiscountLimit.toFixed(2)}
              version={settings.value.version}
              action={setCashierDiscountLimitAction}
            />
          </div>
        </details>
      )}
    </div>
  );
}

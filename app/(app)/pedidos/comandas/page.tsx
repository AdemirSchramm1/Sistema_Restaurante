import type { Metadata } from "next";
import { IdCard, Printer } from "lucide-react";
import { requireContext } from "@/actions/_session";
import {
  createCardsAction,
  rotateCardQrAction,
  setCardActiveAction,
  setTabModeAction,
} from "@/actions/tab-cards";
import { getTabMode } from "@/application/ordering/tab-mode";
import { listCards, type CardFilter } from "@/application/ordering/tab-cards";
import { can } from "@/domain/access/permissions";
import { serverDeps } from "@/infra/server";
import { firstParam } from "@/lib/search-params";
import { ModeSwitch } from "@/components/tab-cards/mode-switch";
import { CardRangeForm } from "@/components/tab-cards/card-range-form";
import { CardList } from "@/components/tab-cards/card-list";
import { NoAccess } from "@/components/layout/no-access";
import { PageHeader } from "@/components/layout/page-header";
import { Link } from "@/components/ui/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Label, Select } from "@/components/ui/input";

export const metadata: Metadata = { title: "Comandas" };
export const dynamic = "force-dynamic";

/** Situação no endereço, em português: `?situacao=livre`. */
const FILTERS: Record<string, CardFilter> = { livre: "FREE", "em-uso": "IN_USE", inativa: "INACTIVE" };

/** Linhas na tela de uma vez: com mais, a busca pelo número e o filtro acham a comanda. */
const SHOWN = 200;

/** Comandas (spec 021), só para o gerente: o modo de conta (US1) e as comandas do restaurante (US2). */
export default async function Page({ searchParams }: PageProps<"/pedidos/comandas">) {
  const ctx = await requireContext();
  if (!can(ctx.roles, "card.manage")) return <NoAccess />;
  const sp = await searchParams;
  const situacao = firstParam(sp.situacao);
  const busca = firstParam(sp.busca) ?? "";
  const deps = serverDeps();
  const [mode, list] = await Promise.all([
    getTabMode(deps, ctx),
    listCards(deps, ctx, { status: situacao ? (FILTERS[situacao] ?? null) : null, search: busca }),
  ]);
  if (!mode.ok || !list.ok) return <NoAccess />;
  const { cards, counts } = list.value;
  const printable = counts.total - counts.inactive;

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Comandas"
        description="Uma conta por pessoa: cada cliente recebe na entrada uma comanda com número e QR code, e paga no caixa o que consumiu."
        actions={
          printable > 0 && (
            <Link
              href="/pedidos/comandas/imprimir"
              className={buttonVariants({ variant: "outline", size: "lg" })}
            >
              <Printer aria-hidden="true" />
              Imprimir comandas
            </Link>
          )
        }
      />
      {/* A troca muda o modo: o quadro volta fechado no modo novo. */}
      <ModeSwitch
        key={mode.value.mode}
        mode={mode.value.mode}
        version={mode.value.version}
        action={setTabModeAction}
      />

      <Card className="grid gap-3">
        <CardTitle>Criar comandas</CardTitle>
        <p className="text-sm text-muted-foreground">
          Números de 1 a 9999, até 500 de uma vez. As que já existem ficam como estão.
        </p>
        <CardRangeForm action={createCardsAction} />
      </Card>

      <section className="grid gap-3" aria-labelledby="lista-comandas">
        <h2 id="lista-comandas" className="text-lg font-semibold">
          Comandas do restaurante
        </h2>
        {counts.total === 0 ? (
          <EmptyState icon={IdCard} title="Nenhuma comanda ainda.">
            Crie as comandas acima e imprima os cartões para entregar na entrada.
          </EmptyState>
        ) : (
          <>
            <form className="flex flex-wrap items-end gap-3" role="search">
              <div className="grid gap-1">
                <Label htmlFor="situacao">Situação</Label>
                <Select id="situacao" name="situacao" defaultValue={situacao ?? ""} size="lg">
                  <option value="">{`Todas (${counts.total})`}</option>
                  <option value="livre">{`Livres (${counts.free})`}</option>
                  <option value="em-uso">{`Em uso (${counts.inUse})`}</option>
                  <option value="inativa">{`Inativas (${counts.inactive})`}</option>
                </Select>
              </div>
              <div className="grid gap-1">
                <Label htmlFor="busca">Número</Label>
                <Input
                  id="busca"
                  name="busca"
                  inputMode="numeric"
                  defaultValue={busca}
                  size="lg"
                  className="w-28"
                />
              </div>
              <Button type="submit" variant="outline" size="lg">
                Filtrar
              </Button>
            </form>
            {cards.length === 0 ? (
              <p role="status" className="text-sm text-muted-foreground">
                Nenhuma comanda com esse filtro.
              </p>
            ) : (
              <>
                {cards.length > SHOWN && (
                  <p role="status" className="text-sm text-muted-foreground">
                    {`Mostrando ${SHOWN} de ${cards.length} comandas. Busque pelo número ou filtre pela situação.`}
                  </p>
                )}
                <CardList
                  cards={cards.slice(0, SHOWN).map((c) => ({
                    id: c.id,
                    number: c.number,
                    label: c.label,
                    active: c.active,
                    version: c.version,
                    total: c.tab ? c.tab.total.toFixed(2) : null,
                  }))}
                  rotateAction={rotateCardQrAction}
                  activeAction={setCardActiveAction}
                />
              </>
            )}
          </>
        )}
      </section>
    </div>
  );
}

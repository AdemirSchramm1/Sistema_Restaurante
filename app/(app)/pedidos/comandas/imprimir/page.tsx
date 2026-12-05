import type { Metadata } from "next";
import { requireContext } from "@/actions/_session";
import { cardQrCodes } from "@/application/ordering/tab-cards";
import { can } from "@/domain/access/permissions";
import { serverDeps } from "@/infra/server";
import { firstParam } from "@/lib/search-params";
import { messageFor } from "@/components/forms/error-messages";
import { CardQrCard } from "@/components/tab-cards/card-qr-card";
import { PrintButton } from "@/components/ordering/print-button";
import { NoAccess } from "@/components/layout/no-access";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { TextLink } from "@/components/ui/text-link";

export const metadata: Metadata = { title: "Imprimir comandas" };
export const dynamic = "force-dynamic";

/** `?de=1&ate=50`: vazio é sem limite; o que não é número vira NaN e o caso de uso recusa. */
function numberParam(raw: string | undefined): number | undefined {
  if (raw === undefined) return undefined;
  return /^\d+$/.test(raw.trim()) ? Number.parseInt(raw.trim(), 10) : Number.NaN;
}

/**
 * Folha para imprimir (spec 021, US2-4): um cartão por comanda ativa da faixa, sem menu e sem
 * botões, no padrão da folha de mesas. Sem faixa, todas as ativas (até 500 de uma vez).
 */
export default async function Page({ searchParams }: PageProps<"/pedidos/comandas/imprimir">) {
  const ctx = await requireContext();
  if (!can(ctx.roles, "card.manage")) return <NoAccess />;
  const sp = await searchParams;
  const de = firstParam(sp.de);
  const ate = firstParam(sp.ate);
  const r = await cardQrCodes(serverDeps(), ctx, { from: numberParam(de), to: numberParam(ate) });
  return (
    <div className="grid gap-4">
      <div className="no-print grid gap-3">
        <TextLink href="/pedidos/comandas" className="inline-flex min-h-11 items-center justify-self-start">
          Voltar para as comandas
        </TextLink>
        <form className="flex flex-wrap items-end gap-3" role="search" aria-label="Faixa de comandas">
          <div className="grid gap-1">
            <Label htmlFor="de">Da comanda</Label>
            <Input id="de" name="de" inputMode="numeric" defaultValue={de} size="lg" className="w-24" />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="ate">até a comanda</Label>
            <Input id="ate" name="ate" inputMode="numeric" defaultValue={ate} size="lg" className="w-24" />
          </div>
          <Button type="submit" variant="outline" size="lg">
            Mostrar
          </Button>
          {r.ok && r.value.cards.length > 0 && <PrintButton size="lg" />}
        </form>
      </div>
      {!r.ok && <Alert>{messageFor(r.error)}</Alert>}
      {r.ok && r.value.cards.length === 0 && (
        <p role="status" className="text-sm text-muted-foreground">
          Nenhuma comanda ativa nessa faixa.
        </p>
      )}
      {r.ok && r.value.cards.length > 0 && (
        // Uma coluna no celular: o QR code de 160 px não cabe em duas colunas abaixo de 640 px.
        <ul className="qr-sheet grid grid-cols-1 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {r.value.cards.map((c) => (
            <li key={c.id} className="break-inside-avoid">
              <CardQrCard restaurantName={r.value.restaurantName} card={c} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

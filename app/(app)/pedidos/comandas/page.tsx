import type { Metadata } from "next";
import { requireContext } from "@/actions/_session";
import { setTabModeAction } from "@/actions/tab-cards";
import { getTabMode } from "@/application/ordering/tab-mode";
import { can } from "@/domain/access/permissions";
import { serverDeps } from "@/infra/server";
import { ModeSwitch } from "@/components/tab-cards/mode-switch";
import { NoAccess } from "@/components/layout/no-access";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = { title: "Comandas" };
export const dynamic = "force-dynamic";

/** Comandas (spec 021), só para o gerente: o modo de conta (US1) e as comandas do restaurante (US2). */
export default async function Page() {
  const ctx = await requireContext();
  if (!can(ctx.roles, "card.manage")) return <NoAccess />;
  const mode = await getTabMode(serverDeps(), ctx);
  if (!mode.ok) return <NoAccess />;
  return (
    <div className="grid gap-6">
      <PageHeader
        title="Comandas"
        description="Uma conta por pessoa: cada cliente recebe na entrada uma comanda com número e QR code, e paga no caixa o que consumiu."
      />
      {/* A troca muda o modo: o quadro volta fechado no modo novo. */}
      <ModeSwitch
        key={mode.value.mode}
        mode={mode.value.mode}
        version={mode.value.version}
        action={setTabModeAction}
      />
    </div>
  );
}

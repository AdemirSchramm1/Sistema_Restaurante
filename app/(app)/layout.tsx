import { requireContext, currentUser } from "@/actions/_session";
import { signOutAction } from "@/actions/auth";
import { serverDeps } from "@/infra/server";
import { getShellInfo } from "@/application/shell";
import { AppShell } from "@/components/layout/app-shell";
import { SessionRenewal } from "@/components/layout/session-renewal";
import { ReviewBanner } from "@/components/audit/review-banner";
import { NoCardsBanner } from "@/components/tab-cards/no-cards-banner";
import { can } from "@/domain/access/permissions";

/**
 * Casco das telas da equipe. Sessão e contexto saem do cache da requisição (spec 012, US4); nome do
 * restaurante, contagem do Repor, itens com saldo negativo (spec 011, FR-007) e os avisos do gerente
 * (revisão da spec 019 e modo Comanda sem comandas, revisão da 021) vêm numa transação só.
 */
export default async function AppLayout({ children }: LayoutProps<"/">) {
  const ctx = await requireContext();
  const [user, shell] = await Promise.all([currentUser(), getShellInfo(serverDeps(), ctx)]);
  return (
    <AppShell
      restaurantName={shell.ok ? shell.value.restaurantName : null}
      userName={user?.name ?? null}
      roles={ctx.roles}
      reorderCount={shell.ok ? (shell.value.reorderCount ?? 0) : 0}
      negativeCount={shell.ok ? (shell.value.negativeCount ?? 0) : 0}
      cardMode={shell.ok && shell.value.tabMode === "CARD"}
      signOut={signOutAction}
    >
      <SessionRenewal />
      {shell.ok && shell.value.noCards && <NoCardsBanner canManage={can(ctx.roles, "card.manage")} />}
      {shell.ok && Boolean(shell.value.pendingReviewWeeks?.length) && (
        <div className="mb-4">
          <ReviewBanner weeks={shell.value.pendingReviewWeeks!} />
        </div>
      )}
      {children}
    </AppShell>
  );
}

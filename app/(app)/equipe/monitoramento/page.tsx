import type { Metadata } from "next";
import { requireContext } from "@/actions/_session";
import { triggerTestErrorAction } from "@/actions/monitoring";
import { can } from "@/domain/access/permissions";
import { TestErrorButton } from "@/components/monitoring/test-error-button";
import { NoAccess } from "@/components/layout/no-access";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

export const metadata: Metadata = { title: "Monitoramento" };
export const dynamic = "force-dynamic";

/** Monitoramento de erros (spec 027, US5): só o gerente vê e gera o erro de teste. */
export default async function Page() {
  const ctx = await requireContext();
  if (!can(ctx.roles, "monitoring.test_error")) return <NoAccess />;
  const on = Boolean(process.env.SENTRY_DSN);
  return (
    <div className="grid gap-4">
      <PageHeader
        title="Monitoramento"
        description="Quando o sistema dá erro, o Sentry manda um e-mail para o dono. Nenhum dado pessoal sai do sistema."
      />
      <Card className="grid gap-3">
        <p className="flex items-center gap-2 text-sm">
          Situação: <Badge tone={on ? "success" : "neutral"}>{on ? "Ligado" : "Desligado"}</Badge>
        </p>
        <p className="max-w-prose text-sm text-muted-foreground">
          {on
            ? "Gere um erro de teste para conferir se o e-mail de aviso chega."
            : "Sem a chave do Sentry (SENTRY_DSN), os erros só vão para o log do servidor. O botão gera o erro do mesmo jeito."}
        </p>
        <TestErrorButton action={triggerTestErrorAction} />
      </Card>
    </div>
  );
}

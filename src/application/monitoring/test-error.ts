import type { Deps } from "../ports";
import type { RequestContext } from "../context";
import { authorize } from "../shared";
import type { Result } from "@/domain/shared/result";
import { MonitoringTestError } from "./report";

/**
 * Erro de teste do gerente (spec 027, US5): lança um erro de verdade, que passa pelo mesmo caminho de
 * um erro real (`onRequestError` → Sentry → e-mail). Outro papel recebe FORBIDDEN, com auditoria.
 */
export async function triggerTestError(deps: Deps, ctx: RequestContext): Promise<Result<never>> {
  const allowed = await authorize(deps, ctx, "monitoring.test_error", "monitoring");
  if (!allowed.ok) return allowed;
  throw new MonitoringTestError();
}

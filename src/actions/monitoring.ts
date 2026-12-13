"use server";

import { serverDeps } from "@/infra/server";
import { triggerTestError } from "@/application/monitoring/test-error";
import { withContext, type ActionState } from "./_session";

/**
 * Erro de teste do gerente (spec 027, US5). Lança de propósito: o `onRequestError` avisa o Sentry
 * como faria com um erro real.
 */
export async function triggerTestErrorAction(): Promise<ActionState<never>> {
  return withContext((ctx) => triggerTestError(serverDeps(), ctx));
}

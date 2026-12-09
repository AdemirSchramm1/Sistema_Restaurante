import type { Deps, Repos } from "../../../src/application/ports";
import { err } from "../../../src/domain/shared/result";

/**
 * Falha no meio, contra o PostgreSQL de verdade (spec 026): as transações do caso de uso veem os
 * repositórios trocados por `patch` (ex.: uma escrita que lança erro ou uma linha que sumiu).
 */
export function withRepos(deps: Deps, patch: (repos: Repos) => Repos): Deps {
  return { ...deps, tenant: (restaurantId, fn) => deps.tenant(restaurantId, (repos) => fn(patch(repos))) };
}

/** O banco recusa toda transação do restaurante (ex.: trava otimista perdida), sem gravar nada. */
export function refusingTenant(deps: Deps): Deps {
  return { ...deps, tenant: async () => err("STALE_RECORD") };
}

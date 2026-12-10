import { newRestaurant, ownerTestDb, type TestEnv } from "../harness";
import { orderingScenario, unwrap } from "../ordering/fixtures";
import type { Repos } from "../../../src/application/ports";
import type { RequestContext } from "../../../src/application/context";
import { d } from "../../../src/domain/shared/decimal";
import { ok } from "../../../src/domain/shared/result";

/** Atalhos dos testes da comanda (spec 021). */

export const db = () => ownerTestDb().$client;

/** Roda `fn` com os repositórios, na transação do restaurante de `ctx`. */
export const inRepos = async <T>(
  env: TestEnv,
  ctx: RequestContext,
  fn: (repos: Repos) => Promise<T>,
): Promise<T> => unwrap(await env.deps.tenant(ctx.restaurantId, async (repos) => ok(await fn(repos))));

/** A versão de agora da ficha (o pedido gravado direto pelo repositório leva a versão). */
export async function recipeVersion(recipeId: string) {
  const version = await db().query<{ id: string }>(
    "select id from recipe_versions where recipe_id = $1 order by number desc limit 1",
    [recipeId],
  );
  return version.rows[0]!.id;
}

/** Restaurante com cardápio (o suco e a versão dele) e o gerente. */
export async function cardScenario(env: TestEnv) {
  const m = await newRestaurant(env, "TABLE");
  const s = await orderingScenario(env, m);
  return { m, s: { ...s, sucoVersion: await recipeVersion(s.suco) } };
}

/** Pedido gravado direto pelo repositório, na conta dada. */
export async function cardOrder(
  env: TestEnv,
  m: RequestContext,
  s: { suco: string; sucoVersion: string },
  o: { tabId: string; tableId: string | null; cardId: string | null; total: string; accessId?: string },
) {
  const id = env.deps.ids.next();
  await inRepos(env, m, (repos) =>
    repos.orders.insert({
      id,
      tableId: o.tableId,
      cardId: o.cardId,
      tabId: o.tabId,
      origin: o.accessId
        ? { source: "QR", menuAccessId: o.accessId }
        : { source: "STAFF", placedBy: m.userId },
      clientRequestId: crypto.randomUUID(),
      businessDay: "2026-10-31",
      total: d(o.total),
      submittedAt: env.clock.now(),
      lines: [
        {
          recipeId: s.suco,
          versionId: s.sucoVersion,
          quantity: 1,
          basePrice: d(o.total),
          unitPrice: d(o.total),
          addons: [],
          removals: [],
          kitchenNote: null,
        },
      ],
    }),
  );
  return id;
}

/** Acesso do celular aberto pelo QR code da comanda (20 minutos), direto pelo repositório. */
export async function cardAccess(env: TestEnv, m: RequestContext, cardId: string) {
  const id = env.deps.ids.next();
  await inRepos(env, m, (repos) =>
    repos.menuAccesses.insert({
      id,
      tableId: null,
      cardId,
      kind: "QR",
      tokenHash: `h-${id}`,
      openedAt: env.clock.now(),
      expiresAt: new Date(env.clock.now().getTime() + 20 * 60_000),
      endedAt: null,
      ip: null,
      userAgent: null,
    }),
  );
  return id;
}

import type { TestEnv } from "../harness";
import { unwrap } from "../ordering/fixtures";
import { billingScenario } from "../billing/fixtures";
import { db, inRepos } from "../comandas/fixtures";
import { createCards, listCards, setCardActive } from "../../../src/application/ordering/tab-cards";
import { getTabMode, setTabMode } from "../../../src/application/ordering/tab-mode";
import { placeStaffOrder } from "../../../src/application/ordering/staff-orders";

/**
 * Cenário das validações da comanda (docs/validacao/): a Mesa 12 da spec 011 (X-Burger com 2 Fatia de
 * queijo a R$ 34,00, Suco a R$ 9,00, taxa de 10%), o caixa aberto e as Comandas 045 a 047, no modo
 * Comanda (ou mesa).
 */
export async function cardModeScenario(env: TestEnv, mode: "CARD" | "TABLE" = "CARD") {
  const b = await billingScenario(env);
  if (mode === "CARD") {
    const { version } = unwrap(await getTabMode(env.deps, b.m));
    unwrap(await setTabMode(env.deps, b.m, { mode: "CARD", version }));
  }
  unwrap(await createCards(env.deps, b.m, { from: 45, to: 47 }));
  const cards = unwrap(await listCards(env.deps, b.m, {})).cards;
  const cardId = (n: number) => cards.find((c) => c.number === n)!.id;
  const printed = await inRepos(env, b.m, (repos) => repos.tabCards.codes(45, 47));
  const qr = (n: number) => printed.find((c) => c.number === n)!.qrToken;
  const burger = () => ({ ...b.s.burger(), kitchenNote: null });
  const juice = () => ({ ...b.s.juice(), kitchenNote: null });
  /** O envio do garçom na comanda `n`, na Mesa 12 ou em `tableId`. */
  const input = (n: number, lines: unknown[], tableId = b.s.table.tableId) => ({
    tableId,
    clientRequestId: crypto.randomUUID(),
    tabIdSeen: null as string | null,
    card: { number: n },
    lines,
  });
  async function staff(n: number, lines: unknown[], tableId?: string) {
    const r = unwrap(await placeStaffOrder(env.deps, b.waiter, input(n, lines, tableId)));
    env.clock.advance(60_000);
    return r;
  }
  /** A conta aberta da comanda, direto do banco. */
  const cardTab = async (n: number) =>
    (
      await db().query<{ id: string }>("select id from table_tabs where card_id = $1 and status = 'OPEN'", [
        cardId(n),
      ])
    ).rows[0]?.id ?? null;
  async function deactivate(n: number) {
    const row = unwrap(await listCards(env.deps, b.m, { search: String(n) })).cards[0]!;
    unwrap(await setCardActive(env.deps, b.m, { id: row.id, active: false, version: row.version }));
  }
  return { ...b, cardId, qr, burger, juice, input, staff, cardTab, deactivate };
}

/** Espera `ms` milissegundos: espalha o começo das chamadas que correm juntas. */
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Conta quantas vezes cada desfecho apareceu, para a mensagem do teste quando ele falha. */
export function tally() {
  const counts: Record<string, number> = {};
  return {
    add: (key: string) => void (counts[key] = (counts[key] ?? 0) + 1),
    toString: () => JSON.stringify(counts),
  };
}

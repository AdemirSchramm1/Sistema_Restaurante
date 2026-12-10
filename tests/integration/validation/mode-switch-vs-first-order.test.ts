import { describe, expect, it } from "vitest";
import { ownerTestDb, testEnv } from "../harness";
import { code, scan, tablet, unwrap } from "../ordering/fixtures";
import { billingScenario } from "../billing/fixtures";
import { sleep, tally } from "./fixtures";
import { getTabMode, setTabMode } from "../../../src/application/ordering/tab-mode";
import { submitOrder } from "../../../src/application/ordering/submit-order";
import { placeStaffOrder } from "../../../src/application/ordering/staff-orders";

/**
 * Validação B2.5 da comanda (docs/validacao/021-comanda-main-3eec604.md): o gerente troca o modo
 * para Comanda no mesmo instante em que o garçom e o celular mandam o primeiro pedido da mesa. Quem
 * chegar primeiro vence, e o banco nunca fica com conta aberta no modo errado.
 */

const RUNS = 30;
const q = (text: string, params: unknown[] = []) => ownerTestDb().$client.query(text, params);

describe("troca de modo × primeiro pedido (validação B2.5)", () => {
  it(`${RUNS} corridas: nenhuma conta no modo errado; celular encerrado na troca; tablet segue ligado`, async () => {
    const env = testEnv();
    const seen = tally();
    const problems: string[] = [];
    for (let i = 0; i < RUNS; i++) {
      const b = await billingScenario(env);
      const r = b.m.restaurantId;
      const { version } = unwrap(await getTabMode(env.deps, b.m));
      const tabletCookie = await tablet(env, b.m, b.s.table.tableId);
      const phone = await scan(env, b.s.table.token);
      const [change, staff, fromPhone] = await Promise.all([
        sleep(Math.random() * 30).then(() => setTabMode(env.deps, b.m, { mode: "CARD", version })),
        sleep(Math.random() * 10).then(() =>
          placeStaffOrder(env.deps, b.waiter, {
            tableId: b.s.table.tableId,
            clientRequestId: crypto.randomUUID(),
            tabIdSeen: null,
            lines: [{ ...b.s.juice(), kitchenNote: null }],
          }),
        ),
        sleep(Math.random() * 10).then(() =>
          submitOrder(env.deps, phone, { clientRequestId: crypto.randomUUID(), lines: [b.s.juice()] }),
        ),
      ]);
      seen.add(`troca=${code(change)} garçom=${code(staff)} celular=${code(fromPhone)}`);

      const mode = (await q("select tab_mode from restaurants where id = $1", [r])).rows[0].tab_mode;
      const ordered = staff.ok || fromPhone.ok;
      if (change.ok && (mode !== "CARD" || ordered))
        problems.push(`${i}: troca venceu, mas modo ${mode} e pedido`);
      if (!change.ok && (code(change) !== "OPEN_TABS_EXIST" || !ordered || mode !== "TABLE"))
        problems.push(`${i}: troca recusada com ${code(change)}, modo ${mode}, pedido ${ordered}`);

      const wrong = await q(
        `select count(*)::int as n from table_tabs where restaurant_id = $1 and status = 'OPEN'
            and ${mode === "CARD" ? "table_id is not null" : "card_id is not null"}`,
        [r],
      );
      if (wrong.rows[0].n) problems.push(`${i}: ${wrong.rows[0].n} conta aberta no modo errado (${mode})`);

      const accesses = (
        await q(
          "select kind, ended_at is not null as ended, end_reason from menu_accesses where restaurant_id = $1",
          [r],
        )
      ).rows as { kind: string; ended: boolean; end_reason: string | null }[];
      const phones = accesses.filter((a) => a.kind === "QR");
      if (mode === "CARD" && phones.some((a) => !a.ended || a.end_reason !== "MODE_CHANGED"))
        problems.push(`${i}: celular não encerrado com MODE_CHANGED: ${JSON.stringify(phones)}`);
      if (accesses.some((a) => a.kind === "TABLET" && a.ended))
        problems.push(`${i}: tablet encerrado na troca`);

      // O tablet continua ligado: no modo Comanda, o envio sem comanda é tela de antes da troca.
      const later = await submitOrder(
        env.deps,
        { qr: null, tablet: tabletCookie },
        {
          clientRequestId: crypto.randomUUID(),
          lines: [b.s.juice()],
        },
      );
      const expected = mode === "CARD" ? "TAB_MODE_CHANGED" : "OK";
      if (code(later) !== expected)
        problems.push(`${i}: tablet depois da corrida (${mode}) = ${code(later)}`);
    }
    expect(problems, `desfechos: ${seen}`).toEqual([]);
  }, 300_000);
});

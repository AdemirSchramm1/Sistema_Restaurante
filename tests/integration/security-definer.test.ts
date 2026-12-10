import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PoolClient } from "pg";
import { ownerTestDb, testDb } from "./harness";

/**
 * Funções SECURITY DEFINER e o `search_path` (validação B1.3, docs/validacao/2026-12-06-021-comanda-
 * main-3eec604.md; regra no ADR 0004). Essas funções rodam como dono do banco, atravessam o RLS e
 * leem tabelas pelo nome curto. Sem `pg_temp` no fim do `search_path`, o Postgres procura primeiro
 * no esquema temporário da sessão: quem conecta como a aplicação cria uma tabela temporária com o
 * mesmo nome e a função lê a tabela falsa. Aqui cada função é atacada assim, como `app_login`.
 */

type Attack = {
  /** A chamada da função, com o valor forjado em `$1`. */
  call: string;
  /** As tabelas falsas, com as colunas que a função lê, e a linha forjada em cada uma. */
  fakes: string[];
  /** A tabela que o ataque mira (a sessão enxerga a falsa no lugar dela). */
  target: string;
};

const FORGED = "codigo-forjado";
const forgedUser = "00000000-0000-7000-8000-00000000f0f0";
const fakeId = "00000000-0000-7000-8000-00000000fa4e";
const fakeRestaurant = "00000000-0000-7000-8000-00000000bbbb";

const attacks: Record<string, Attack> = {
  app_membership_for_user: {
    call: "select * from app_membership_for_user($1::uuid)",
    target: "memberships",
    fakes: [
      `create temp table memberships (id uuid, restaurant_id uuid, user_id uuid, active boolean) on commit drop`,
      `insert into memberships values ('${fakeId}', '${fakeRestaurant}', '${forgedUser}', true)`,
      `create temp table membership_roles (membership_id uuid, role text) on commit drop`,
      `insert into membership_roles values ('${fakeId}', 'OWNER')`,
    ],
  },
  app_invitation_by_token_hash: {
    call: "select * from app_invitation_by_token_hash($1)",
    target: "invitations",
    fakes: [
      `create temp table invitations (id uuid, restaurant_id uuid, token_hash text) on commit drop`,
      `insert into invitations values ('${fakeId}', '${fakeRestaurant}', '${FORGED}')`,
    ],
  },
  app_table_by_qr_token: {
    call: "select * from app_table_by_qr_token($1)",
    target: "dining_tables",
    fakes: [
      `create temp table dining_tables (id uuid, restaurant_id uuid, active boolean, qr_token text, tablet_token text) on commit drop`,
      `insert into dining_tables values ('${fakeId}', '${fakeRestaurant}', true, '${FORGED}', '${FORGED}')`,
    ],
  },
  app_table_by_tablet_token: {
    call: "select * from app_table_by_tablet_token($1)",
    target: "dining_tables",
    fakes: [
      `create temp table dining_tables (id uuid, restaurant_id uuid, active boolean, qr_token text, tablet_token text) on commit drop`,
      `insert into dining_tables values ('${fakeId}', '${fakeRestaurant}', true, '${FORGED}', '${FORGED}')`,
    ],
  },
  app_menu_access_by_token_hash: {
    call: "select * from app_menu_access_by_token_hash($1)",
    target: "menu_accesses",
    fakes: [
      `create temp table menu_accesses (id uuid, restaurant_id uuid, kind public.menu_access_kind, token_hash text) on commit drop`,
      `insert into menu_accesses values ('${fakeId}', '${fakeRestaurant}', 'TABLET', '${FORGED}')`,
    ],
  },
  app_tab_card_by_qr_token: {
    call: "select * from app_tab_card_by_qr_token($1)",
    target: "tab_cards",
    fakes: [
      `create temp table tab_cards (id uuid, restaurant_id uuid, active boolean, qr_token text) on commit drop`,
      `insert into tab_cards values ('${fakeId}', '${fakeRestaurant}', true, '${FORGED}')`,
    ],
  },
};

let session: PoolClient;

beforeAll(async () => {
  session = await testDb().$client.connect();
});

afterAll(() => {
  // A conexão tinha tabelas temporárias: não volta para o pool.
  session.release(true);
});

/** Roda o ataque numa transação desfeita no fim; devolve o que a sessão e a função enxergam. */
async function attack(a: Attack) {
  await session.query("begin");
  try {
    for (const stmt of a.fakes) await session.query(stmt);
    const seen = await session.query<{ n: number }>(`select count(*)::int as n from ${a.target}`);
    const arg = a.call.includes("::uuid") ? forgedUser : FORGED;
    const answer = await session.query(a.call, [arg]);
    return { sessionSeesFake: seen.rows[0]!.n, rows: answer.rows };
  } finally {
    await session.query("rollback");
  }
}

describe("funções SECURITY DEFINER ignoram tabelas temporárias (validação B1.3, ADR 0004)", () => {
  it("a conexão da aplicação é app_login, sem ser dona das tabelas", async () => {
    const r = await session.query<{ u: string }>("select current_user as u");
    expect(r.rows[0]!.u).not.toBe("postgres");
  });

  for (const [fn, a] of Object.entries(attacks)) {
    it(`${fn}: a tabela temporária ${a.target} não muda a resposta`, async () => {
      const { sessionSeesFake, rows } = await attack(a);
      // Controle: o ataque está montado, a sessão lê a tabela falsa no lugar da verdadeira.
      expect(sessionSeesFake).toBe(1);
      // A função lê só a tabela de verdade, onde o valor forjado não existe.
      expect(rows).toEqual([]);
    });
  }

  it("toda função SECURITY DEFINER, de hoje ou futura, termina o search_path em pg_temp", async () => {
    const r = await ownerTestDb().$client.query<{ fn: string; config: string[] | null }>(
      `select p.oid::regprocedure::text as fn, p.proconfig as config
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where p.prosecdef and n.nspname not in ('pg_catalog', 'information_schema')
        order by 1`,
    );
    // Sem as funções conhecidas a varredura passaria sem olhar nada.
    const names = r.rows.map((row) => row.fn.split("(")[0]);
    for (const fn of Object.keys(attacks)) expect(names).toContain(fn);

    const wrong = r.rows
      .map((row) => {
        const setting = (row.config ?? []).find((c) => c.startsWith("search_path="));
        const path =
          setting
            ?.slice("search_path=".length)
            .split(",")
            .map((s) => s.trim()) ?? [];
        return { fn: row.fn, path: setting ?? "(sem search_path)", last: path.at(-1) };
      })
      .filter((row) => row.last !== "pg_temp")
      .map((row) => `${row.fn}: ${row.path}`);
    expect(wrong).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { ownerTestDb } from "../harness";
import { ORDER_STATUSES } from "../../../src/domain/ordering/order";
import { screenStampRepository } from "../../../src/infra/db/repositories/screen-stamp-repository";

/**
 * Situações do pedido "em aberto": na cozinha ou esperando a entrega. É o que o carimbo das telas
 * pergunta ("mudou algo?") e o que o índice parcial `orders_active` guarda (validação da 020, A3.2).
 * Situação nova no enum precisa entrar numa das duas listas: se for em aberto, entra também no
 * índice (migração nova) e no carimbo (`screen-stamp-repository.ts`); senão a tela não se atualiza
 * sozinha com ela, ou o carimbo volta a ler a tabela inteira de pedidos.
 */
const OPEN = ["RECEIVED", "PREPARING", "READY"];
const FINISHED = ["DELIVERED", "CANCELLED"];

const R = "00000000-0000-7000-8000-000000000001";

/** As situações de uma lista SQL: `'A', 'B'` ou `ARRAY['A'::order_status, …]`. */
const statuses = (list: string) => [...list.matchAll(/'([A-Z_]+)'/g)].map((m) => m[1]!).sort();

async function enumValues(): Promise<string[]> {
  const r = await ownerTestDb().$client.query<{ v: string }>(
    "select unnest(enum_range(null::order_status))::text as v",
  );
  return r.rows.map((x) => x.v);
}

/** O SQL do carimbo de uma tela, sem ir ao banco. */
async function stampSql(kind: "kitchen" | "ready" | "staff"): Promise<string> {
  const dialect = new PgDialect();
  let text = "";
  const tx = {
    execute: async (s: Parameters<PgDialect["sqlToQuery"]>[0]) => {
      text = dialect.sqlToQuery(s).sql;
      return { rows: [{ stamp: null }] };
    },
  };
  const parts = kind === "kitchen" ? { kind, lateBefore: new Date(0) } : { kind };
  await screenStampRepository(tx as never, R).read(parts as never);
  return text;
}

describe("situações em aberto: enum, índice orders_active e carimbo andam juntos (validação 020, A3.2)", () => {
  it("o enum do banco tem as mesmas situações do domínio", async () => {
    expect(await enumValues()).toEqual([...ORDER_STATUSES]);
  });

  it("toda situação do enum está classificada como em aberto ou encerrada", async () => {
    for (const v of await enumValues())
      expect(
        OPEN.includes(v) !== FINISHED.includes(v),
        `situação ${v}: classifique em OPEN ou FINISHED; se for em aberto, inclua no índice orders_active e no carimbo`,
      ).toBe(true);
  });

  it("o índice orders_active guarda exatamente as situações em aberto", async () => {
    const r = await ownerTestDb().$client.query<{ def: string }>(
      "select indexdef as def from pg_indexes where tablename = 'orders' and indexname = 'orders_active'",
    );
    expect(r.rows).toHaveLength(1);
    const where = /WHERE \((.*)\)$/.exec(r.rows[0]!.def)?.[1] ?? "";
    expect(statuses(where)).toEqual([...OPEN].sort());
  });

  it.each(["kitchen", "ready", "staff"] as const)(
    "o carimbo (%s) pergunta pelas mesmas situações do índice",
    async (kind) => {
      const text = await stampSql(kind);
      const filters = [...text.matchAll(/o\.restaurant_id = \$\d+ and o\.status in \(([^)]*)\)/g)];
      expect(filters).toHaveLength(1);
      expect(statuses(filters[0]![1]!)).toEqual([...OPEN].sort());
    },
  );
});

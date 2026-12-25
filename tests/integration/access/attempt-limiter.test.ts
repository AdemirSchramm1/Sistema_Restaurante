import { afterAll, describe, expect, it, inject } from "vitest";
import { createDb } from "../../../src/infra/db/db";
import { pgAttemptLimiter } from "../../../src/infra/rate-limit/pg-attempt-limiter";
import { FixedClock, ownerTestDb, testDb } from "../harness";

/**
 * Spec 023, FR-001 e US1 cenário 5: a contagem fica no PostgreSQL, vale para todas as instâncias e
 * não zera quando uma instância reinicia. Janela fixa; a hora vem do relógio injetado.
 */
const rule = { windowSeconds: 60, max: 3 };
let n = 0;
const key = () => `teste:${Date.now()}-${++n}`;
const other = createDb(inject("appUrl"), 2); // "outra instância": outro pool, outro objeto
afterAll(() => other.$client.end());

describe("limitador de tentativas no PostgreSQL (spec 023)", () => {
  it("aceita até o máximo e recusa depois, com o tempo que falta para a janela acabar", async () => {
    const clock = new FixedClock();
    const limiter = pgAttemptLimiter(testDb(), clock);
    const k = key();
    const got = [];
    for (let i = 0; i < 3; i++) got.push(await limiter.consume(k, rule));
    clock.advance(20_000);
    got.push(await limiter.consume(k, rule));
    expect(got).toEqual([
      { allowed: true, retryAfterSeconds: 0 },
      { allowed: true, retryAfterSeconds: 0 },
      { allowed: true, retryAfterSeconds: 0 },
      { allowed: false, retryAfterSeconds: 40 },
    ]);
  });

  it("janela vencida começa do zero", async () => {
    const clock = new FixedClock();
    const limiter = pgAttemptLimiter(testDb(), clock);
    const k = key();
    for (let i = 0; i < 4; i++) await limiter.consume(k, rule);
    clock.advance(60_000);
    expect(await limiter.consume(k, rule)).toEqual({ allowed: true, retryAfterSeconds: 0 });
  });

  it("a contagem vale entre instâncias e sobrevive ao reinício (objeto novo)", async () => {
    const clock = new FixedClock();
    const k = key();
    const a = pgAttemptLimiter(testDb(), clock);
    const b = pgAttemptLimiter(other, clock);
    await a.consume(k, rule);
    await b.consume(k, rule);
    await a.consume(k, rule);
    expect((await b.consume(k, rule)).allowed).toBe(false);
    const fresh = createDb(inject("appUrl"), 1);
    const restarted = pgAttemptLimiter(fresh, clock);
    expect((await restarted.consume(k, rule)).allowed).toBe(false);
    await fresh.$client.end();
  });

  it("rajada paralela não passa do máximo", async () => {
    const limiter = pgAttemptLimiter(testDb(), new FixedClock());
    const k = key();
    const r = await Promise.all(
      Array.from({ length: 30 }, () => limiter.consume(k, { windowSeconds: 60, max: 10 })),
    );
    expect(r.filter((x) => x.allowed)).toHaveLength(10);
  });

  it("release devolve uma vez sem passar de zero; reset apaga a contagem", async () => {
    const limiter = pgAttemptLimiter(testDb(), new FixedClock());
    const k = key();
    for (let i = 0; i < 3; i++) await limiter.consume(k, rule);
    await limiter.release(k);
    expect((await limiter.consume(k, rule)).allowed).toBe(true);
    expect((await limiter.consume(k, rule)).allowed).toBe(false);

    const z = key();
    await limiter.release(z); // sem linha: nada acontece
    await limiter.consume(z, rule);
    await limiter.release(z);
    await limiter.release(z);
    const { rows } = await ownerTestDb().$client.query("select count from rate_limits where key = $1", [z]);
    expect(rows[0].count).toBe(0);

    await limiter.reset(k);
    expect((await limiter.consume(k, rule)).allowed).toBe(true);
  });

  it("janela nova apaga linhas vencidas há mais de 1 dia (FR-007)", async () => {
    const clock = new FixedClock();
    const limiter = pgAttemptLimiter(testDb(), clock);
    const old = key();
    await limiter.consume(old, rule);
    clock.advance(25 * 60 * 60 * 1000);
    await limiter.consume(key(), rule);
    const { rows } = await ownerTestDb().$client.query("select 1 from rate_limits where key = $1", [old]);
    expect(rows).toHaveLength(0);
  });

  it("uma tentativa conta numa ida só ao banco, também a primeira da janela, que faz a limpeza (spec 028, FR-006)", async () => {
    const clock = new FixedClock();
    const k = key();
    const counted = countingDb();
    const limiter = pgAttemptLimiter(counted.db, clock);
    try {
      await limiter.consume(k, rule);
      expect(counted.take()).toBe(1);
      await limiter.consume(k, rule);
      expect(counted.take()).toBe(1);
    } finally {
      await counted.db.$client.end();
    }
  });
});

describe("várias chaves numa consulta (spec 028, FR-004)", () => {
  const ipRule = { windowSeconds: 60, max: 5 };
  it("conta todas numa ida só e passa só se todas cabem; a recusa espera a janela mais longa", async () => {
    const clock = new FixedClock();
    const counted = countingDb();
    const limiter = pgAttemptLimiter(counted.db, clock);
    const card = key();
    const ip = key();
    try {
      const got = [];
      for (let i = 0; i < 4; i++)
        got.push(
          await limiter.consumeAll([
            { key: card, rule: { windowSeconds: 3600, max: 3 } },
            { key: ip, rule: ipRule },
          ]),
        );
      expect(counted.take()).toBe(4);
      expect(got.map((g) => g.allowed)).toEqual([true, true, true, false]);
      expect(got[3]!.retryAfterSeconds).toBe(3600);
      // O IP estoura antes numa outra chave: espera só o minuto dele.
      const other = key();
      const r = await limiter.consumeAll([
        { key: other, rule: { windowSeconds: 3600, max: 99 } },
        { key: ip, rule: ipRule },
      ]);
      expect(r).toEqual({ allowed: true, retryAfterSeconds: 0 });
      clock.advance(10_000);
      expect(
        await limiter.consumeAll([
          { key: other, rule: { windowSeconds: 3600, max: 99 } },
          { key: ip, rule: ipRule },
        ]),
      ).toEqual({
        allowed: false,
        retryAfterSeconds: 50,
      });
      expect(await limiter.consumeAll([])).toEqual({ allowed: true, retryAfterSeconds: 0 });
    } finally {
      await counted.db.$client.end();
    }
  });

  it("rajadas paralelas em duas instâncias, com as chaves em ordens diferentes, não travam e não passam do máximo", async () => {
    const clock = new FixedClock();
    const a = pgAttemptLimiter(testDb(), clock);
    const b = pgAttemptLimiter(other, clock);
    const k1 = key();
    const k2 = key();
    const big = { windowSeconds: 60, max: 1000 };
    const r = await Promise.all(
      Array.from({ length: 40 }, (_, i) =>
        i % 2
          ? a.consumeAll([
              { key: k1, rule: { windowSeconds: 60, max: 15 } },
              { key: k2, rule: big },
            ])
          : b.consumeAll([
              { key: k2, rule: big },
              { key: k1, rule: { windowSeconds: 60, max: 15 } },
            ]),
      ),
    );
    expect(r.filter((x) => x.allowed)).toHaveLength(15);
    const { rows } = await ownerTestDb().$client.query<{ count: number }>(
      "select count from rate_limits where key = any($1) order by key",
      [[k1, k2]],
    );
    expect(rows.map((x) => x.count)).toEqual([40, 40]);
  });

  it("a limpeza das linhas vencidas não apaga uma chave que está sendo contada", async () => {
    const clock = new FixedClock();
    const limiter = pgAttemptLimiter(testDb(), clock);
    const old = key();
    const stale = key();
    await limiter.consume(old, rule);
    await limiter.consume(stale, rule);
    clock.advance(25 * 60 * 60 * 1000);
    expect(await limiter.consumeAll([{ key: old, rule }])).toEqual({ allowed: true, retryAfterSeconds: 0 });
    const { rows } = await ownerTestDb().$client.query<{ key: string; count: number }>(
      "select key, count from rate_limits where key = any($1)",
      [[old, stale]],
    );
    expect(rows).toEqual([{ key: old, count: 1 }]);
  });
});

/** Banco com o papel da aplicação que conta as idas (cada `query` do cliente). */
function countingDb() {
  const db = createDb(inject("appUrl"), 1);
  let n = 0;
  db.$client.on("connect", (client) => {
    const query = client.query.bind(client) as (...args: unknown[]) => unknown;
    (client as unknown as { query: (...args: unknown[]) => unknown }).query = (...args: unknown[]) => {
      n++;
      return query(...args);
    };
  });
  return {
    db,
    take() {
      const v = n;
      n = 0;
      return v;
    },
  };
}

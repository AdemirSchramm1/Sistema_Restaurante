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
});

import { afterAll, beforeAll, describe, it, expect } from "vitest";
import { inject } from "vitest";
import { Client } from "pg";
import { testEnv } from "../harness";
import { billingScenario } from "../billing/fixtures";
import { runMigrations } from "../../../src/infra/db/migrate";
import { formatReport, runDrill, type BranchApi } from "../../../scripts/operacao/drill";

/**
 * Simulado de restauração (docs/sistema/07-operacao.md, seção 4): cria a branch num ponto do
 * passado, compara as checagens com a produção filtrada pelo mesmo corte e apaga a branch. Aqui a
 * "branch" é o próprio banco de teste (nada se perdeu) ou um banco vazio (tudo se perdeu).
 */

const emptyDb = `restaurante_simulado_${process.pid}`;
let emptyUrl = "";

function withDatabase(url: string, db: string) {
  const u = new URL(url);
  u.pathname = `/${db}`;
  return u.toString();
}

beforeAll(async () => {
  const admin = new Client({ connectionString: inject("ownerUrl") });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${emptyDb} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${emptyDb}`);
  await admin.end();
  emptyUrl = withDatabase(inject("ownerUrl"), emptyDb);
  await runMigrations(emptyUrl);
});

afterAll(async () => {
  const admin = new Client({ connectionString: inject("ownerUrl") });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${emptyDb} WITH (FORCE)`);
  await admin.end();
});

function fakeNeon(branchUrl: () => string) {
  const log: string[] = [];
  const created: Array<{ name: string; parentTimestamp: Date }> = [];
  const api: BranchApi = {
    async createBranch(o) {
      created.push(o);
      log.push(`create ${o.name}`);
      return "br-simulado";
    },
    async connectionUri(id) {
      log.push(`uri ${id}`);
      return branchUrl();
    },
    async deleteBranch(id) {
      log.push(`delete ${id}`);
    },
  };
  return { api, log, created };
}

describe("simulado de restauração", () => {
  it("branch igual à produção no corte: sem diferença, e a branch é apagada no fim", async () => {
    const env = testEnv();
    const b = await billingScenario(env);
    await b.s.place([b.s.juice(2)]);
    const at = new Date("2026-10-31T13:00:00Z");
    expect(env.clock.now() < new Date("2026-10-31T12:55:00Z")).toBe(true);
    const neon = fakeNeon(() => inject("ownerUrl"));

    const result = await runDrill({
      neon: neon.api,
      productionUrl: inject("ownerUrl"),
      at,
      marginMinutes: 5,
      keepBranch: false,
    });

    expect(neon.created).toEqual([{ name: "simulado-20261031-1300", parentTimestamp: at }]);
    expect(neon.log).toEqual(["create simulado-20261031-1300", "uri br-simulado", "delete br-simulado"]);
    expect(result.cutoff).toEqual(new Date(at.getTime() - 5 * 60_000));
    expect(result.differences).toEqual([]);
    expect(result.integrity).toEqual({ production: [], restored: [] });
    expect(result.ok).toBe(true);
    expect(
      result.totals.find((t) => t.restaurantId === b.m.restaurantId && t.check === "pedidos")?.value,
    ).toBe("1");
    expect(formatReport(result)).toContain("Resultado: OK");
  });

  it("branch sem os dados: aponta cada diferença, falha e ainda apaga a branch", async () => {
    const env = testEnv();
    const b = await billingScenario(env);
    await b.s.place([b.s.juice(2)]);
    const neon = fakeNeon(() => emptyUrl);

    const result = await runDrill({
      neon: neon.api,
      productionUrl: inject("ownerUrl"),
      at: new Date(env.clock.now().getTime() + 10 * 60_000),
      marginMinutes: 5,
      keepBranch: false,
    });

    expect(result.ok).toBe(false);
    expect(result.differences).toContainEqual({
      restaurantId: b.m.restaurantId,
      check: "pedidos",
      production: "1",
      restored: null,
    });
    expect(neon.log.at(-1)).toBe("delete br-simulado");
    const report = formatReport(result);
    expect(report).toContain("Resultado: DIFERENÇA");
    expect(report).toContain(`| ${b.m.restaurantId} | pedidos | 1 | (não existe) |`);

    // O log da CI do repositório público é público: o resumo não mostra restaurante nem número.
    const summary = formatReport(result, { summary: true });
    expect(summary).toContain("Resultado: DIFERENÇA");
    expect(summary).toMatch(/Diferenças: \d+ checagens em 1 restaurante/);
    expect(summary).not.toContain(b.m.restaurantId);
    expect(summary).not.toContain("| pedidos |");
  });

  it("apaga a branch mesmo quando a conexão com ela falha", async () => {
    const neon = fakeNeon(() => "postgresql://ninguem:x@127.0.0.1:1/nada");
    await expect(
      runDrill({
        neon: neon.api,
        productionUrl: inject("ownerUrl"),
        at: new Date("2026-10-31T12:00:00Z"),
        marginMinutes: 5,
        keepBranch: false,
      }),
    ).rejects.toThrow();
    expect(neon.log.at(-1)).toBe("delete br-simulado");
  });

  it("com --manter-branch, a branch fica para investigar", async () => {
    const neon = fakeNeon(() => inject("ownerUrl"));
    const result = await runDrill({
      neon: neon.api,
      productionUrl: inject("ownerUrl"),
      at: new Date("2026-10-31T12:00:00Z"),
      marginMinutes: 5,
      keepBranch: true,
    });
    expect(neon.log).not.toContain("delete br-simulado");
    expect(formatReport(result)).toContain("mantida: br-simulado");
  });
});

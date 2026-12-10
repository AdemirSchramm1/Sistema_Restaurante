import { Client } from "pg";
import {
  compareTotals,
  runChecks,
  type BalanceMismatch,
  type CheckRow,
  type Difference,
  type Queryable,
} from "./checks";

/**
 * Simulado de restauração (docs/sistema/07-operacao.md, seção 4): cria uma branch do Neon num ponto
 * do passado, roda as checagens nela e na produção (as duas filtradas pelo mesmo corte), compara e
 * apaga a branch. O corte fica `marginMinutes` antes do ponto, para que uma transação que começou
 * pouco antes do ponto e terminou depois não apareça como diferença.
 */

export type BranchApi = {
  createBranch(b: { name: string; parentTimestamp: Date }): Promise<string>;
  connectionUri(branchId: string): Promise<string>;
  deleteBranch(branchId: string): Promise<void>;
};

export type DrillResult = {
  at: Date;
  cutoff: Date;
  branchName: string;
  branchId: string;
  keptBranch: boolean;
  totals: CheckRow[];
  differences: Difference[];
  integrity: { production: BalanceMismatch[]; restored: BalanceMismatch[] };
  ok: boolean;
};

const pad = (n: number) => String(n).padStart(2, "0");
const branchName = (at: Date) =>
  `simulado-${at.getUTCFullYear()}${pad(at.getUTCMonth() + 1)}${pad(at.getUTCDate())}-${pad(at.getUTCHours())}${pad(at.getUTCMinutes())}`;

async function withClient<T>(url: string, fn: (db: Queryable) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: url, connectionTimeoutMillis: 30_000 });
  await client.connect();
  try {
    await client.query("set default_transaction_read_only = on");
    return await fn(client);
  } finally {
    await client.end();
  }
}

/** Compara dois bancos pelo mesmo corte. Usado no simulado e na conferência do pg_dump. */
export async function compareDatabases(productionUrl: string, restoredUrl: string, cutoff: Date) {
  const restored = await withClient(restoredUrl, (db) => runChecks(db, cutoff));
  const production = await withClient(productionUrl, (db) => runChecks(db, cutoff));
  return {
    totals: production.totals,
    differences: compareTotals(production.totals, restored.totals),
    integrity: { production: production.integrity, restored: restored.integrity },
  };
}

export async function runDrill(o: {
  neon: BranchApi;
  productionUrl: string;
  at: Date;
  marginMinutes: number;
  keepBranch: boolean;
}): Promise<DrillResult> {
  const cutoff = new Date(o.at.getTime() - o.marginMinutes * 60_000);
  const name = branchName(o.at);
  const branchId = await o.neon.createBranch({ name, parentTimestamp: o.at });
  try {
    const url = await o.neon.connectionUri(branchId);
    const c = await compareDatabases(o.productionUrl, url, cutoff);
    return {
      at: o.at,
      cutoff,
      branchName: name,
      branchId,
      keptBranch: o.keepBranch,
      ...c,
      ok:
        c.differences.length === 0 &&
        c.integrity.production.length === 0 &&
        c.integrity.restored.length === 0,
    };
  } finally {
    if (!o.keepBranch) await o.neon.deleteBranch(branchId);
  }
}

const show = (v: string | null) => v ?? "(não existe)";

type ReportInput = Pick<DrillResult, "cutoff" | "totals" | "differences" | "integrity" | "ok"> &
  Partial<Pick<DrillResult, "at" | "branchName" | "branchId" | "keptBranch">> & { title?: string };

/**
 * Relatório em Markdown, para colar no registro do simulado. Com `summary`, só os totais de
 * diferenças, sem id de restaurante nem número do negócio: é o que vai para o log da CI, que é
 * público enquanto o repositório for público.
 */
export function formatReport(r: ReportInput, o: { summary?: boolean } = {}): string {
  const restaurants = new Set(r.totals.map((t) => t.restaurantId)).size;
  const withOrders = r.totals.filter((t) => t.check === "pedidos").length;
  const lines = [
    `# ${r.title ?? "Simulado de restauração"}`,
    ``,
    ...(r.at ? [`- Ponto restaurado: ${r.at.toISOString()}`] : []),
    `- Corte das checagens: ${r.cutoff.toISOString()}`,
    ...(r.branchName
      ? [`- Branch: ${r.branchName} (${r.keptBranch ? `mantida: ${r.branchId}` : "apagada no fim"})`]
      : []),
    `- Restaurantes na produção até o corte: ${restaurants} (com pedidos: ${withOrders})`,
    `- Resultado: ${r.ok ? "OK" : "DIFERENÇA"}`,
    ``,
  ];
  if (o.summary) {
    const affected = new Set(r.differences.map((d) => d.restaurantId)).size;
    lines.push(
      `- Diferenças: ${r.differences.length} checagens em ${affected} restaurante(s)`,
      `- Saldo diferente do livro: ${r.integrity.production.length} item(ns) na produção, ${r.integrity.restored.length} no restaurado`,
      ``,
    );
    return lines.join("\n");
  }
  if (r.differences.length) {
    lines.push(
      `## Diferenças`,
      ``,
      `| Restaurante | Checagem | Produção | Restaurado |`,
      `|---|---|---|---|`,
    );
    for (const d of r.differences)
      lines.push(`| ${d.restaurantId} | ${d.check} | ${show(d.production)} | ${show(d.restored)} |`);
    lines.push(``);
  }
  for (const [side, list] of [
    ["produção", r.integrity.production],
    ["restaurado", r.integrity.restored],
  ] as const) {
    if (!list.length) continue;
    lines.push(
      `## Saldo diferente do livro (${side})`,
      ``,
      `| Restaurante | Item | Saldo | Livro |`,
      `|---|---|---|---|`,
    );
    for (const m of list) lines.push(`| ${m.restaurantId} | ${m.itemId} | ${m.projected} | ${m.ledger} |`);
    lines.push(``);
  }
  return lines.join("\n");
}

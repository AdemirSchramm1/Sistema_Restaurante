/**
 * Simulado de restauração no Neon (docs/sistema/07-operacao.md, seção 4).
 *
 *   pnpm ops:simulado [--em 2026-12-10T12:00:00Z] [--margem 5] [--manter-branch] [--relatorio arq.md] [--resumo]
 *
 * `--resumo` imprime só os totais (para o log da CI, público); o relatório completo vai para
 * `--relatorio` ou para a tela sem `--resumo`.
 *
 * Ambiente: NEON_API_KEY, NEON_PROJECT_ID, NEON_BRANCH_ID (branch de produção; vazio = padrão),
 * NEON_DATABASE (neondb), NEON_ROLE (neondb_owner) e PRODUCTION_CHECK_URL (URL da produção com o
 * papel dono; de preferência a do compute só de leitura). Sai com código 1 se houver diferença.
 */
import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import "../load-env";
import { formatReport, runDrill } from "./drill";
import { neonApi } from "./neon";

function env(name: string, fallback?: string): string {
  const v = process.env[name] || fallback;
  if (!v) throw new Error(`Defina ${name} (docs/sistema/07-operacao.md, seção 4)`);
  return v;
}

const { values } = parseArgs({
  options: {
    em: { type: "string" },
    margem: { type: "string", default: "5" },
    "manter-branch": { type: "boolean", default: false },
    relatorio: { type: "string" },
    resumo: { type: "boolean", default: false },
  },
});

// Sem --em: uma hora atrás, dentro de qualquer janela de histórico (a menor, do plano Free, é 6 h).
const at = values.em ? new Date(values.em) : new Date(Date.now() - 60 * 60_000);
if (Number.isNaN(at.getTime())) throw new Error(`--em inválido: ${values.em} (use 2026-12-10T12:00:00Z)`);
const marginMinutes = Number.parseInt(values.margem, 10);

const result = await runDrill({
  neon: neonApi({
    apiKey: env("NEON_API_KEY"),
    projectId: env("NEON_PROJECT_ID"),
    parentBranchId: process.env.NEON_BRANCH_ID || undefined,
    database: env("NEON_DATABASE", "neondb"),
    role: env("NEON_ROLE", "neondb_owner"),
  }),
  productionUrl: env("PRODUCTION_CHECK_URL"),
  at,
  marginMinutes,
  keepBranch: values["manter-branch"],
});

console.log(formatReport(result, { summary: values.resumo }));
if (values.relatorio) writeFileSync(values.relatorio, formatReport(result));
process.exit(result.ok ? 0 : 1);

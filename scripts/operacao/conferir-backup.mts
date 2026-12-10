/**
 * Confere um pg_dump restaurado contra a produção (docs/sistema/07-operacao.md, seção 3).
 *
 *   pnpm ops:conferir-backup --restaurado <url> --corte 2026-12-10T05:55:00Z [--resumo]
 *
 * PRODUCTION_CHECK_URL: produção com o papel dono. O corte fica alguns minutos antes do início do
 * pg_dump (o dump é uma foto do banco no início). Sai com código 1 se houver diferença.
 */
import { parseArgs } from "node:util";
import "../load-env";
import { compareDatabases, formatReport } from "./drill";

const { values } = parseArgs({
  options: {
    restaurado: { type: "string" },
    corte: { type: "string" },
    resumo: { type: "boolean", default: false },
  },
});
const production = process.env.PRODUCTION_CHECK_URL;
if (!production || !values.restaurado || !values.corte)
  throw new Error("Use --restaurado <url> --corte <data> e defina PRODUCTION_CHECK_URL");
const cutoff = new Date(values.corte);
if (Number.isNaN(cutoff.getTime())) throw new Error(`--corte inválido: ${values.corte}`);

const c = await compareDatabases(production, values.restaurado, cutoff);
const ok = c.differences.length === 0 && c.integrity.restored.length === 0;
console.log(formatReport({ ...c, cutoff, ok, title: "Conferência do backup" }, { summary: values.resumo }));
process.exit(ok ? 0 : 1);

import "./load-env";
import { Client } from "pg";

/**
 * Só para o banco descartável da CI (nunca em produção). Dois ajustes, depois de um teste de tela
 * cair porque o servidor ficou mais de 5 s sem responder a dois logins ao mesmo tempo (PR #88,
 * docs/sistema/06-ci-cd.md, seção 4):
 *
 * - O banco não espera o disco confirmar cada gravação (`fsync`, `synchronous_commit` e
 *   `full_page_writes` desligados). O disco da máquina da CI às vezes para alguns segundos; o banco
 *   morre junto com o job, então não há o que proteger de uma queda.
 * - O banco registra consulta que passa de 1 s e espera por trava que passa de 1 s
 *   (`log_min_duration_statement`, `log_lock_waits`). O log do serviço sai no fim do job: se a
 *   espera voltar, ele mostra onde foi.
 */
const url = process.env.DATABASE_MIGRATION_URL;
if (!url) throw new Error("Defina DATABASE_MIGRATION_URL");
const settings: Record<string, string> = {
  fsync: "off",
  synchronous_commit: "off",
  full_page_writes: "off",
  log_min_duration_statement: "1s",
  log_lock_waits: "on",
};
const c = new Client({ connectionString: url });
await c.connect();
for (const [name, value] of Object.entries(settings)) await c.query(`ALTER SYSTEM SET ${name} = '${value}'`);
await c.query("SELECT pg_reload_conf()");
// O recarregamento é assíncrono: confere que os valores já valem antes de os testes começarem.
for (let i = 0; ; i++) {
  const { rows } = await c.query<{ name: string; setting: string }>(
    "SELECT name, setting FROM pg_settings WHERE name = ANY($1)",
    [Object.keys(settings)],
  );
  const fsync = rows.find((r) => r.name === "fsync")?.setting;
  if (fsync === "off") break;
  if (i > 50) throw new Error("o banco não aplicou os ajustes da CI");
  await new Promise((r) => setTimeout(r, 100));
}
await c.end();
console.log("Banco da CI ajustado: sem esperar o disco, registrando consultas e travas lentas.");

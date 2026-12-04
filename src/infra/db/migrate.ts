import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import path from "node:path";
import { Pool } from "pg";

export const MIGRATIONS_FOLDER = path.resolve(import.meta.dirname, "migrations");

/**
 * Quanto o migrador espera por uma tabela em uso (validação da 021, achado 2). O Drizzle roda todas
 * as migrações pendentes numa transação só, e algumas travam a tabela inteira: esperando uma
 * transação longa, ele deixaria todo o app na fila atrás dele.
 */
const LOCK_TIMEOUT_MS = 3000;
const LOCK_NOT_AVAILABLE = "55P03";

const LOCK_TIMEOUT_MESSAGE =
  "A migração esperou 3 s por uma tabela em uso e desistiu sem mudar nada. Rode de novo daqui a pouco, de preferência fora do horário de movimento.";

/** O erro do PostgreSQL vem direto ou embrulhado pelo Drizzle (`cause`). */
function isLockTimeout(e: unknown): boolean {
  for (let x = e; x instanceof Error; x = x.cause)
    if ((x as { code?: unknown }).code === LOCK_NOT_AVAILABLE) return true;
  return false;
}

export async function runMigrations(url: string): Promise<void> {
  const pool = new Pool({ connectionString: url, max: 1, lock_timeout: LOCK_TIMEOUT_MS });
  try {
    await migrate(drizzle(pool), { migrationsFolder: MIGRATIONS_FOLDER });
  } catch (e) {
    if (isLockTimeout(e)) throw new Error(LOCK_TIMEOUT_MESSAGE, { cause: e });
    throw e;
  } finally {
    await pool.end();
  }
}

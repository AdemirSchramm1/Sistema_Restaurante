import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export type Schema = typeof schema;
export type Db = NodePgDatabase<Schema> & { $client: Pool };
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * Conexão parada fecha em 5 s (docs/sistema/08-deploy.md, passo 3): no Fluid Compute da Vercel a
 * instância é suspensa entre pedidos, e conexão aberta durante a suspensão vira conexão "fantasma" no
 * pooler do Neon. Em tráfego, a conexão é reusada antes disso.
 */
export const POOL_IDLE_TIMEOUT_MS = 5000;

/**
 * `attach` recebe o pool para acompanhar o ciclo da instância (`attachDatabasePool` de
 * `@vercel/functions`, ligado em `src/infra/server.ts`).
 */
export function createDb(url: string, max = 10, attach?: (pool: Pool) => void): Db {
  const pool = new Pool({ connectionString: url, max, idleTimeoutMillis: POOL_IDLE_TIMEOUT_MS });
  attach?.(pool);
  return drizzle(pool, { schema });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Transação com o restaurante definido para o RLS (ADR 0004). Vale só dentro da transação.
 *
 * `begin` e `set_config` vão numa ida só ao banco (spec 020, FR-003): uma consulta simples com as
 * duas instruções. O id vem da sessão (nunca do cliente) e ainda assim só passa se for um UUID, por
 * isso pode ir no texto da consulta. Erro desfaz tudo (`rollback`) e a conexão volta limpa ao pool.
 */
export async function withTenantTx<T>(db: Db, restaurantId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  if (!UUID.test(restaurantId)) throw new Error("Restaurante inválido para a transação.");
  const client = await db.$client.connect();
  let destroy = false;
  // Emprestada, a conexão fica sem o ouvinte de erro do pool: se o banco a derruba (reinício,
  // tempo de transação parada), o evento `error` viraria erro solto no processo. Aqui ele só marca
  // a conexão para sair do pool; a consulta em curso (ou a próxima) falha e o `catch` desfaz.
  const onError = () => {
    destroy = true;
  };
  client.on("error", onError);
  try {
    await client.query(`begin; select set_config('app.restaurant_id', '${restaurantId}', true)`);
    const r = await fn(drizzle(client, { schema }) as unknown as Tx);
    await client.query("commit");
    return r;
  } catch (e) {
    // `rollback` sem transação só avisa; se nem ele responde, a conexão não volta ao pool.
    await client.query("rollback").catch(() => {
      destroy = true;
    });
    throw e;
  } finally {
    client.off("error", onError);
    client.release(destroy);
  }
}

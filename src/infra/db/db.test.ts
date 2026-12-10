import { describe, expect, it, vi } from "vitest";
import type { Pool } from "pg";
import { createDb, POOL_IDLE_TIMEOUT_MS } from "./db";

// Fluid Compute da Vercel (docs/sistema/08-deploy.md, passo 3): a conexão parada fecha logo e o pool é
// entregue ao `attachDatabasePool`, que fecha as paradas antes de a instância ser suspensa.
describe("createDb", () => {
  it("fecha a conexão parada em 5 s e mantém o máximo por instância", async () => {
    const db = createDb("postgres://u:p@127.0.0.1:1/x", 7);
    expect(POOL_IDLE_TIMEOUT_MS).toBe(5000);
    expect(db.$client.options.idleTimeoutMillis).toBe(5000);
    expect(db.$client.options.max).toBe(7);
    await db.$client.end();
  });

  it("entrega o pool a quem acompanha o ciclo da instância", async () => {
    const attach = vi.fn<(pool: Pool) => void>();
    const db = createDb("postgres://u:p@127.0.0.1:1/x", 10, attach);
    expect(attach).toHaveBeenCalledExactlyOnceWith(db.$client);
    await db.$client.end();
  });

  it("sem acompanhante, o máximo padrão é 10", async () => {
    const db = createDb("postgres://u:p@127.0.0.1:1/x");
    expect(db.$client.options.max).toBe(10);
    await db.$client.end();
  });
});

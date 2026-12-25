import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import pg from "pg";

/**
 * Os testes de tela leem o QR code da mesma Mesa 12 a cada teste, umas 75 vezes por parte da CI em
 * poucos minutos; o limite de leituras (spec 028) é de 40 por hora por mesa, e passaria. Como o
 * servidor conta a hora com o próprio relógio, o teste começa uma hora nova no banco antes de ler,
 * do jeito que `expireMenuAccesses` recua os 20 minutos (dono da tabela, `DATABASE_MIGRATION_URL`).
 * O limite em si é testado na integração (`menu-access-limits.test.ts`).
 */
export async function newScanHour(qrPath: string) {
  if (!process.env.DATABASE_MIGRATION_URL && existsSync(".env.local")) process.loadEnvFile(".env.local");
  const url = process.env.DATABASE_MIGRATION_URL;
  if (!url) return;
  const token = decodeURIComponent(qrPath.split("/").at(-1)!);
  const key = `tableScan:${createHash("sha256").update(token).digest("hex")}`;
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query("delete from rate_limits where key = $1", [key]);
  } finally {
    await client.end();
  }
}

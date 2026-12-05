import { afterAll, describe, expect, inject, it } from "vitest";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Client } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { MIGRATIONS_FOLDER, runMigrations } from "../../src/infra/db/migrate";

/**
 * Migração com o restaurante funcionando (validação da 021, achado 2). O migrador roda todas as
 * migrações pendentes numa transação só, e a 0018 trava `orders` inteira. Se uma transação longa
 * estiver lendo os pedidos, o migrador não pode ficar esperando: atrás dele, todo pedido novo também
 * esperaria. Ele desiste em poucos segundos, sem mudar nada, e roda de novo depois.
 */

const DB = `restaurante_migracao_${process.pid}_${Date.now()}`;
const urlOf = (db: string) => {
  const u = new URL(inject("ownerUrl"));
  u.pathname = `/${db}`;
  return u.toString();
};
const url = urlOf(DB);
const open: Client[] = [];
let folder: string | undefined;

async function connect(target: string) {
  const c = new Client({ connectionString: target });
  await c.connect();
  open.push(c);
  return c;
}

/** Banco novo com as migrações até a 0017, como estaria um restaurante antes da comanda. */
async function databaseBefore0018() {
  const admin = await connect(inject("ownerUrl"));
  await admin.query(`create database ${DB}`);
  folder = await mkdtemp(path.join(os.tmpdir(), "migracoes-"));
  await cp(MIGRATIONS_FOLDER, folder, { recursive: true });
  const journalPath = path.join(folder, "meta", "_journal.json");
  const journal = JSON.parse(await readFile(journalPath, "utf8")) as { entries: { tag: string }[] };
  const upTo = journal.entries.findIndex((e) => e.tag === "0017_small_operation");
  journal.entries = journal.entries.slice(0, upTo + 1);
  await writeFile(journalPath, JSON.stringify(journal));
  const c = await connect(url);
  await migrate(drizzle(c), { migrationsFolder: folder });
}

afterAll(async () => {
  for (const c of open.splice(0)) await c.end().catch(() => undefined);
  const admin = new Client({ connectionString: inject("ownerUrl") });
  await admin.connect();
  await admin.query(`drop database if exists ${DB} with (force)`);
  await admin.end();
  if (folder) await rm(folder, { recursive: true, force: true });
});

describe("migração com o restaurante funcionando (validação da 021, achado 2)", () => {
  it("tabela em uso por outra transação: desiste em poucos segundos sem mudar nada; depois aplica tudo", async () => {
    await databaseBefore0018();
    const reading = await connect(url);
    await reading.query("begin");
    await reading.query("select count(*) from orders");

    const started = Date.now();
    await expect(runMigrations(url)).rejects.toThrow(
      "A migração esperou 3 s por uma tabela em uso e desistiu sem mudar nada. Rode de novo daqui a pouco, de preferência fora do horário de movimento.",
    );
    expect(Date.now() - started).toBeLessThan(10_000);

    const db = await connect(url);
    const applied = async () =>
      (await db.query<{ n: number }>("select count(*)::int as n from drizzle.__drizzle_migrations")).rows[0]!
        .n;
    const tabCards = async () =>
      (await db.query<{ t: string | null }>("select to_regclass('tab_cards')::text as t")).rows[0]!.t;
    expect(await applied()).toBe(18);
    expect(await tabCards()).toBeNull();

    await reading.query("rollback");
    await runMigrations(url);
    expect(await tabCards()).toBe("tab_cards");
    expect(await applied()).toBeGreaterThan(18);
  }, 25_000);
});

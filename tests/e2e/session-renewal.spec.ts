import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { signUp } from "./helpers";

/**
 * Renovação diária da sessão no navegador (validação de 2026-12-06, A1.2). A sessão vale 7 dias e,
 * no primeiro uso depois de 1 dia, ganha mais 7 no banco. O cookie também precisa ganhar: ele foi
 * gravado no login com validade de 7 dias, e o navegador o apaga nessa data, renovado ou não no banco.
 * Antes da correção a renovação acontecia na renderização da tela, onde o Next não deixa gravar cookie:
 * o banco ia para 7 dias e o cookie ficava com a data do login, e quem usava todo dia saía no 7º dia.
 *
 * O servidor decide pelo próprio relógio; para não esperar um dia, o teste recua no banco (só com
 * DATABASE_MIGRATION_URL, que a CI define) e no navegador a sessão e o cookie em 1 dia.
 */
const DAY = 24 * 60 * 60 * 1000;
const COOKIE = "better-auth.session_token";

async function query<T>(sql: string, args: unknown[]): Promise<T[]> {
  const client = new pg.Client({ connectionString: process.env.DATABASE_MIGRATION_URL });
  await client.connect();
  try {
    return (await client.query(sql, args)).rows as T[];
  } finally {
    await client.end();
  }
}

/** Dias que faltam para a sessão vencer: no banco e no cookie do navegador. */
async function daysLeft(page: Page, email: string) {
  const [row] = await query<{ expires_at: Date }>(
    "select s.expires_at from sessions s join users u on u.id = s.user_id where u.email = $1",
    [email],
  );
  const cookie = (await page.context().cookies()).find((c) => c.name === COOKIE)!;
  return {
    db: (row!.expires_at.getTime() - Date.now()) / DAY,
    cookie: (cookie.expires * 1000 - Date.now()) / DAY,
  };
}

/** Faz de conta que o login (ou a última renovação) foi há 1 dia e 1 minuto. */
async function oneDayLater(page: Page, email: string) {
  await query(
    `update sessions s
        set expires_at = s.expires_at - interval '1 day 1 minute', updated_at = s.updated_at - interval '1 day 1 minute'
       from users u
      where u.id = s.user_id and u.email = $1`,
    [email],
  );
  const cookie = (await page.context().cookies()).find((c) => c.name === COOKIE)!;
  await page.context().addCookies([{ ...cookie, expires: cookie.expires - (DAY + 60_000) / 1000 }]);
}

test("quem usa todo dia: abrir a tela no dia seguinte renova a sessão no banco e o cookie do navegador", async ({
  page,
}) => {
  const email = await signUp(page);
  await oneDayLater(page, email);
  const before = await daysLeft(page, email);
  expect(before.db).toBeLessThan(6.01);
  expect(before.cookie).toBeLessThan(6.01);

  // Primeira tela do dia, aberta do zero (o navegador recém-ligado, um F5).
  await page.goto("/estoque/itens");
  await expect(page.getByRole("heading", { name: "Itens" })).toBeVisible();
  await expect
    .poll(async () => {
      const left = await daysLeft(page, email);
      return [left.db > 6.99, left.cookie > 6.99];
    })
    .toEqual([true, true]);

  // E segue entrando: depois de mais 6 dias e 23 horas o cookie do login já teria vencido.
  await oneDayLater(page, email);
  await page.goto("/estoque/itens");
  await expect.poll(async () => (await daysLeft(page, email)).cookie > 6.99).toBe(true);
  await page.goto("/caixa");
  await expect(page).toHaveURL(/\/caixa/);
});

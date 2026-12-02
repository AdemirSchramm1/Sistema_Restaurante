// Cookie de sessão de alguém do restaurante de exemplo (`pnpm db:seed`), sem passar pelo login.
// Cria uma sessão no banco e assina o token como o Better Auth (HMAC-SHA256 com BETTER_AUTH_SECRET).
// Uso: node scripts/perf/seed-cookie.mjs MANAGER > /tmp/cookie.txt   (papel: MANAGER, CHEF, WAITER…)
// DATABASE_MIGRATION_URL (dono das tabelas) e BETTER_AUTH_SECRET vêm do ambiente ou do .env.local.
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import pg from "pg";

const env = {
  ...Object.fromEntries(
    readFileSync(".env.local", "utf8")
      .split("\n")
      .filter((l) => /^[A-Z_]+=/.test(l))
      .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")]),
  ),
  ...process.env,
};
const role = process.argv[2] ?? "MANAGER";
const restaurant = process.env.RESTAURANT ?? "Restaurante Sabor da Serra";

const client = new pg.Client({ connectionString: env.DATABASE_MIGRATION_URL });
await client.connect();
try {
  const { rows } = await client.query(
    `select m.user_id from memberships m
       join restaurants r on r.id = m.restaurant_id
       join membership_roles mr on mr.membership_id = m.id
      where r.name = $1 and mr.role = $2 limit 1`,
    [restaurant, role],
  );
  if (!rows[0]) throw new Error(`ninguém com o papel ${role} em ${restaurant}`);
  const token = randomBytes(24).toString("base64url");
  await client.query(
    `insert into sessions (id, token, user_id, expires_at) values ($1, $2, $3, now() + interval '1 day')`,
    [randomUUID(), token, rows[0].user_id],
  );
  const signature = createHmac("sha256", env.BETTER_AUTH_SECRET).update(token).digest("base64");
  console.log(`better-auth.session_token=${encodeURIComponent(`${token}.${signature}`)}`);
} finally {
  await client.end();
}

// Cria um usuário com o papel no restaurante e imprime o cookie da sessão. Uso: node zz-role-cookie.mjs <restaurant_id> <ROLE>
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import pg from "pg";
const [rid, role] = process.argv.slice(2);
const c = new pg.Client(process.env.DATABASE_MIGRATION_URL); await c.connect();
const uid = randomUUID(), mid = randomUUID();
await c.query(`insert into users(id,name,email,email_verified) values ($1,$2,$3,true)`, [uid, `${role} teste`, `${role.toLowerCase()}-${uid.slice(0, 8)}@${process.env.EMAIL_DOMAIN ?? "exemplo.invalid"}`]);
await c.query(`insert into memberships(id,restaurant_id,created_at,updated_at,user_id) values ($1,$2,now(),now(),$3)`, [mid, rid, uid]);
await c.query(`insert into membership_roles(id,restaurant_id,created_at,membership_id,role) values ($1,$2,now(),$3,$4)`, [randomUUID(), rid, mid, role]);
const token = randomBytes(24).toString("base64url");
await c.query(`insert into sessions (id, token, user_id, expires_at) values ($1,$2,$3, now() + interval '1 day')`, [randomUUID(), token, uid]);
const sig = createHmac("sha256", process.env.BETTER_AUTH_SECRET).update(token).digest("base64");
console.log(`better-auth.session_token=${encodeURIComponent(`${token}.${sig}`)}`);
await c.end();

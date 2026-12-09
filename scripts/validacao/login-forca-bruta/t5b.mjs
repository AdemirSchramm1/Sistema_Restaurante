// Conta de teste local, sem dado real: defina no ambiente OWNER_EMAIL, OWNER_PASSWORD, NOBODY_EMAIL, INVITEE_PASSWORD, BOT_PASSWORD e EMAIL_DOMAIN.
const { OWNER_EMAIL, OWNER_PASSWORD, NOBODY_EMAIL, INVITEE_PASSWORD } = process.env;
// t5b.mjs <base> <origin>: a sessão aberta antes de uma redefinição de senha continua valendo depois?
import { readdirSync, readFileSync } from "node:fs";
import { api } from "./lib.mjs";
const [base, origin] = process.argv.slice(2);
process.env.ORIGIN = origin;
const login = await api(base, "/sign-in/email", { email: OWNER_EMAIL, password: OWNER_PASSWORD }, { ip: "100.68.0.1" });
const cookie = login.setCookie[0].split(";")[0];
const session = async () => { const r = await fetch(`${base}/api/auth/get-session`, { headers: { cookie, "x-sim-ip": "100.68.0.9" } }); const j = await r.json(); return j?.session ? `válida (expira ${j.session.expiresAt})` : "inválida"; };
console.log("sessão do 'invasor' antes:", await session());
await api(base, "/request-password-reset", { email: OWNER_EMAIL, redirectTo: "/redefinir-senha" }, { ip: "100.68.0.2" });
await new Promise((r) => setTimeout(r, 800));
const last = readdirSync(".mail").sort().map((f) => JSON.parse(readFileSync(`.mail/${f}`, "utf8"))).filter((m) => m.to === OWNER_EMAIL).at(-1);
const token = last.text.match(/reset-password\/([^?\s]+)/)[1];
const rr = await api(base, "/reset-password", { newPassword: OWNER_PASSWORD, token }, { ip: "100.68.0.3" });
console.log("redefinição pela dona:", rr.status, rr.text);
console.log("sessão do 'invasor' depois:", await session());

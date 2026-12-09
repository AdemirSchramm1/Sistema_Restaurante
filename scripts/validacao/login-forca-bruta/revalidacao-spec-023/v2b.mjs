// Conta de teste local, sem dado real: defina no ambiente OWNER_EMAIL, OWNER_PASSWORD, NOBODY_EMAIL, INVITEE_PASSWORD, BOT_PASSWORD e EMAIL_DOMAIN.
const { OWNER_EMAIL, OWNER_PASSWORD, NOBODY_EMAIL, INVITEE_PASSWORD } = process.env;
// v2b.mjs <base-2-instancias> <origin>: revalidação depois da spec 023 (mesmos cenários do relatório).
import { readdirSync, readFileSync } from "node:fs";
import { action, api, signinOutcome, summarize } from "./lib.mjs";
const [base, origin] = process.argv.slice(2);
process.env.ORIGIN = origin;
const victim = NOBODY_EMAIL;
const tag = Date.now().toString(36);
const mails = (to) => readdirSync(".mail").filter((f) => JSON.parse(readFileSync(`.mail/${f}`, "utf8")).to === to).length;
const msg = (r) => { const m = r.text.match(/Muitas tentativas[^"]*/); if (m) return `espera`; if (r.redirect) return "ok→" + r.redirect.split(";")[0]; const e = r.text.match(/"message":"([^"]+)"/); return e ? e[1] : `${r.status}`; };
async function run(label, n, fn) { const res = []; for (let i = 0; i < n; i++) res.push(await fn(i)); console.log(`${label}: ${summarize(res)}`); return res; }
// convite

// API
const st = [];
for (const p of ["/sign-in/email", "/sign-up/email", "/request-password-reset", "/reset-password"]) st.push(`${p} ${(await api(base, p, { email: victim, password: "x12345678", name: "x", newPassword: "x", token: "x" }, { ip: "100.90.0.6" })).status}`);
console.log("API POST:", st.join(" · "));
const link = []; for (let i = 0; i < 22; i++) link.push(String((await fetch(`${base}/api/auth/reset-password/tok${i}?callbackURL=%2F`, { headers: { "x-sim-ip": "100.90.0.7" }, redirect: "manual" })).status));
console.log("Link de redefinição GET, mesmo IP, 2 instâncias:", summarize(link));

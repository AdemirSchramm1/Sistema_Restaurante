// Conta de teste local, sem dado real: defina no ambiente OWNER_EMAIL, OWNER_PASSWORD, NOBODY_EMAIL, INVITEE_PASSWORD, BOT_PASSWORD e EMAIL_DOMAIN.
const { OWNER_EMAIL, OWNER_PASSWORD, NOBODY_EMAIL, INVITEE_PASSWORD } = process.env;
// v2.mjs <base-2-instancias> <origin>: revalidação depois da spec 023 (mesmos cenários do relatório).
import { readdirSync, readFileSync } from "node:fs";
import { action, api, signinOutcome, summarize } from "./lib.mjs";
const [base, origin] = process.argv.slice(2);
process.env.ORIGIN = origin;
const tag = Date.now().toString(36);
const mails = (to) => readdirSync(".mail").filter((f) => JSON.parse(readFileSync(`.mail/${f}`, "utf8")).to === to).length;
const msg = (r) => { const m = r.text.match(/Muitas tentativas[^"]*/); if (m) return `espera`; if (r.redirect) return "ok→" + r.redirect.split(";")[0]; const e = r.text.match(/"message":"([^"]+)"/); return e ? e[1] : `${r.status}`; };
async function run(label, n, fn) { const res = []; for (let i = 0; i < n; i++) res.push(await fn(i)); console.log(`${label}: ${summarize(res)}`); return res; }
// login, 2 instâncias, e-mail novo (conta criada antes), 100 IPs
const victim = `vitima-${tag}@${process.env.EMAIL_DOMAIN}`;
await action(base, "signup", { email: victim, restaurantName: "Vítima", password: OWNER_PASSWORD }, { ip: "100.90.0.1" });
const back = {};
await run("Login, 2 instâncias, 100 IPs, mesmo e-mail", 100, async (i) => { const r = await action(base, "signin", { email: victim, password: `Err${i}abc` }, { ip: `198.18.${i}.1` }); back[r.backend] = (back[r.backend] ?? 0) + 1; return signinOutcome(r); });
console.log("  pedidos por instância:", JSON.stringify(back));
// esqueci a senha
let m0 = mails(victim);
await run("Esqueci a senha, tela, mesmo IP", 100, () => action(base, "reset", { email: victim }, { ip: "100.90.0.2" }).then(msg));
await new Promise((r) => setTimeout(r, 1500)); console.log(`  e-mails para a vítima: ${mails(victim) - m0}`); m0 = mails(victim);
await run("Esqueci a senha, tela, 100 IPs", 100, (i) => action(base, "reset", { email: victim }, { ip: `198.19.${i}.1` }).then(msg));
await new Promise((r) => setTimeout(r, 1500)); console.log(`  e-mails para a vítima: ${mails(victim) - m0}`);
// cadastro
await run("Cadastro, tela, mesmo IP", 10, (i) => action(base, "signup", { email: `bot-${tag}-${i}@${process.env.EMAIL_DOMAIN}`, restaurantName: `Bot ${i}`, password: process.env.BOT_PASSWORD }, { ip: "100.90.0.3" }).then(msg));
await run("Cadastro, tela, mesmo IP, senha curta (não conta)", 8, (i) => action(base, "signup", { email: `typo-${tag}-${i}@${process.env.EMAIL_DOMAIN}`, restaurantName: `Typo ${i}`, password: "curta" }, { ip: "100.90.0.4" }).then(msg));
// convite
await run("Convite, token inventado, mesmo IP", 25, (i) => action(base, "accept", { token: `inventado${tag}${i}`, password: process.env.BOT_PASSWORD, name: "Bot" }, { ip: "100.90.0.5", path: `/convite/x${i}` }).then(msg));
// API
const st = [];
for (const p of ["/sign-in/email", "/sign-up/email", "/request-password-reset", "/reset-password"]) st.push(`${p} ${(await api(base, p, { email: victim, password: "x12345678", name: "x", newPassword: "x", token: "x" }, { ip: "100.90.0.6" })).status}`);
console.log("API POST:", st.join(" · "));
const link = []; for (let i = 0; i < 22; i++) link.push(String((await fetch(`${base}/api/auth/reset-password/tok${i}?callbackURL=%2F`, { headers: { "x-sim-ip": "100.90.0.7" }, redirect: "manual" })).status));
console.log("Link de redefinição GET, mesmo IP, 2 instâncias:", summarize(link));

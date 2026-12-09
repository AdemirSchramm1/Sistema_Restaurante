// Conta de teste local, sem dado real: defina no ambiente OWNER_EMAIL, OWNER_PASSWORD, NOBODY_EMAIL, INVITEE_PASSWORD, BOT_PASSWORD e EMAIL_DOMAIN.
const { OWNER_EMAIL, OWNER_PASSWORD, NOBODY_EMAIL, INVITEE_PASSWORD } = process.env;
// t3.mjs <base> <origin>: "esqueci a senha", cadastro e aceite de convite, 100 vezes cada, pela tela
// (ação de servidor) e pela API do Better Auth; mesmo IP e IPs diferentes. Conta e-mails gravados em .mail.
import { readdirSync, readFileSync } from "node:fs";
import { action, api, summarize } from "./lib.mjs";
const [base, origin] = process.argv.slice(2);
process.env.ORIGIN = origin;
const mailsTo = (to) => readdirSync(".mail").filter((f) => JSON.parse(readFileSync(`.mail/${f}`, "utf8")).to === to).length;
const victim = OWNER_EMAIL;
const tag = Date.now().toString(36);
async function run(label, fn, after = async () => "") {
  const res = []; const t0 = Date.now();
  for (let i = 0; i < 100; i++) res.push(await fn(i));
  await new Promise((r) => setTimeout(r, 1500));
  console.log(`${label} [${((Date.now() - t0) / 1000).toFixed(1)} s]: ${summarize(res)} ${await after()}`);
}
const st = (r) => (r.status === 429 ? `429(retry ${r.retry}s)` : String(r.status));
const screen = (r) => (r.status === 200 ? (r.redirect ? `200→${r.redirect}` : "200") : String(r.status));
let m0 = mailsTo(victim);
const mailDelta = async () => { const m = mailsTo(victim); const d = m - m0; m0 = m; return `→ e-mails novos para a vítima: ${d}`; };
await run("Esqueci a senha, tela, mesmo IP", () => action(base, "reset", { email: victim }, { ip: "203.0.113.40" }).then(screen), mailDelta);
await run("Esqueci a senha, tela, 100 IPs", (i) => action(base, "reset", { email: victim }, { ip: `198.51.100.${i + 1}` }).then(screen), mailDelta);
await run("Esqueci a senha, API, mesmo IP", () => api(base, "/request-password-reset", { email: victim, redirectTo: "/redefinir-senha" }, { ip: "203.0.113.41" }).then(st), mailDelta);
await run("Esqueci a senha, API, 100 IPs", (i) => api(base, "/request-password-reset", { email: victim, redirectTo: "/redefinir-senha" }, { ip: `192.0.2.${i + 1}` }).then(st), mailDelta);
await run("Cadastro, tela, mesmo IP (e-mails novos)", (i) => action(base, "signup", { email: `bot-${tag}-${i}@${process.env.EMAIL_DOMAIN}`, restaurantName: `Bot ${i}`, password: process.env.BOT_PASSWORD }, { ip: "203.0.113.42" }).then(screen));
await run("Cadastro, API, mesmo IP (e-mails novos)", (i) => api(base, "/sign-up/email", { email: `api-${tag}-${i}@${process.env.EMAIL_DOMAIN}`, name: "Bot", password: process.env.BOT_PASSWORD }, { ip: "203.0.113.43" }).then(st));
await run("Cadastro, API, 100 IPs (e-mails novos)", (i) => api(base, "/sign-up/email", { email: `apiip-${tag}-${i}@${process.env.EMAIL_DOMAIN}`, name: "Bot", password: process.env.BOT_PASSWORD }, { ip: `192.0.2.${i + 101 > 254 ? i : i + 101}` }).then(st));
const conv = (r) => (r.text.includes("inválido") || r.text.includes("INVITATION") ? "convite inválido" : screen(r));
await run("Convite, tela, mesmo IP, token inventado", (i) => action(base, "accept", { token: `tokenInventado${tag}${i}`, password: process.env.BOT_PASSWORD, name: "Bot" }, { ip: "203.0.113.44", path: `/convite/x${i}` }).then(conv));
let gets = [];
for (let i = 0; i < 100; i++) gets.push((await fetch(`${base}/convite/tokenInventado${i}`, { headers: { "x-sim-ip": "203.0.113.45" } })).status);
console.log(`Convite, página GET com token inventado, mesmo IP: ${summarize(gets.map(String))}`);

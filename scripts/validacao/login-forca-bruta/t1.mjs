// Conta de teste local, sem dado real: defina no ambiente OWNER_EMAIL, OWNER_PASSWORD, NOBODY_EMAIL, INVITEE_PASSWORD, BOT_PASSWORD e EMAIL_DOMAIN.
const { OWNER_EMAIL, OWNER_PASSWORD, NOBODY_EMAIL, INVITEE_PASSWORD } = process.env;
// t1.mjs <base> <ipHeader>: 100 senhas erradas no mesmo e-mail, pela tela (ação de servidor) e pela
// API (/api/auth/sign-in/email); do mesmo IP e de 100 IPs diferentes. Depois mede quanto dura a recusa.
import { action, api, signinOutcome, summarize } from "./lib.mjs";
const [base, ipHeader = "x-sim-ip"] = process.argv.slice(2);
const email = OWNER_EMAIL;
const apiOutcome = (r) => (r.status === 429 ? `429(retry ${r.retry}s)` : `${r.status}`);
async function run(label, fn) {
  const res = []; const t0 = Date.now();
  for (let i = 0; i < 100; i++) res.push(await fn(i));
  console.log(`${label} [${((Date.now() - t0) / 1000).toFixed(1)} s]: ${summarize(res)}`);
}
await run("Tela, mesmo IP", (i) => action(base, "signin", { email, password: `Errada${i}xx` }, { ip: "203.0.113.10", ipHeader }).then(signinOutcome));
await run("Tela, 100 IPs", (i) => action(base, "signin", { email, password: `Errada${i}xx` }, { ip: `198.51.100.${i + 1}`, ipHeader }).then(signinOutcome));
const sameIp = "203.0.113.20";
await run("API, mesmo IP", (i) => api(base, "/sign-in/email", { email, password: `Errada${i}xx` }, { ip: sameIp, ipHeader }).then(apiOutcome));
await run("API, 100 IPs", (i) => api(base, "/sign-in/email", { email, password: `Errada${i}xx` }, { ip: `192.0.2.${i + 1}`, ipHeader }).then(apiOutcome));
// duração: depois do bloqueio, testa a cada 1 s até voltar
const t0 = Date.now();
for (;;) {
  const r = await api(base, "/sign-in/email", { email, password: "ErradaDeNovo" }, { ip: sameIp, ipHeader });
  if (r.status !== 429) { console.log(`API, mesmo IP: recusa 429 terminou após ${((Date.now() - t0) / 1000).toFixed(1)} s (status ${r.status})`); break; }
  await new Promise((r) => setTimeout(r, 1000));
}
// a senha certa ainda entra depois de 200 erradas? (sem bloqueio de conta)
const ok = await action(base, "signin", { email, password: OWNER_PASSWORD }, { ip: "203.0.113.99", ipHeader });
console.log("Senha certa depois de 200+ erradas:", signinOutcome(ok));

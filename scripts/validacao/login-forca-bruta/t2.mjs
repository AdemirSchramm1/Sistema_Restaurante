// Conta de teste local, sem dado real: defina no ambiente OWNER_EMAIL, OWNER_PASSWORD, NOBODY_EMAIL, INVITEE_PASSWORD, BOT_PASSWORD e EMAIL_DOMAIN.
const { OWNER_EMAIL, OWNER_PASSWORD, NOBODY_EMAIL, INVITEE_PASSWORD } = process.env;
// t2.mjs <base-2-instancias> <origin>: mesmo IP, login e "esqueci a senha" pela API, atrás do
// balanceador com duas instâncias (round-robin). Mostra quantas passam em cada instância.
import { readdirSync, readFileSync } from "node:fs";
import { api } from "./lib.mjs";
const [base, origin] = process.argv.slice(2);
process.env.ORIGIN = origin;
const mails = () => readdirSync(".mail").filter((f) => JSON.parse(readFileSync(`.mail/${f}`, "utf8")).to === OWNER_EMAIL).length;
async function probe(label, path, body, n) {
  const ok = {}, lim = {};
  for (let i = 0; i < n; i++) {
    const r = await api(base, path, body(i), { ip: "203.0.113.77" });
    const b = r.backend;
    if (r.status === 429) lim[b] = (lim[b] ?? 0) + 1; else ok[b] = (ok[b] ?? 0) + 1;
  }
  console.log(`${label}: aceitas por instância ${JSON.stringify(ok)}, 429 por instância ${JSON.stringify(lim)}`);
}
await probe("Login API, 100 tentativas, mesmo IP", "/sign-in/email", (i) => ({ email: OWNER_EMAIL, password: `Err${i}abcd` }), 100);
const m0 = mails();
await probe("Esqueci a senha API, 100 pedidos, mesmo IP", "/request-password-reset", () => ({ email: OWNER_EMAIL, redirectTo: "/redefinir-senha" }), 100);
await new Promise((r) => setTimeout(r, 1500));
console.log(`e-mails para a vítima nesse minuto: ${mails() - m0}`);

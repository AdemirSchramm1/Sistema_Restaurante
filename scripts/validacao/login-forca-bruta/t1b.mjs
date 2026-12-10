// Conta de teste local, sem dado real: defina no ambiente OWNER_EMAIL, OWNER_PASSWORD, NOBODY_EMAIL, INVITEE_PASSWORD, BOT_PASSWORD e EMAIL_DOMAIN.
const { OWNER_EMAIL, OWNER_PASSWORD, NOBODY_EMAIL, INVITEE_PASSWORD } = process.env;
// t1b.mjs <base> <ipHeader>: duração da recusa 429 na API de login (mesmo IP), medida desde o 1º 429.
import { api } from "./lib.mjs";
const [base, ipHeader = "x-sim-ip"] = process.argv.slice(2);
const ip = `203.0.113.${Math.floor(Math.random() * 200) + 30}`;
const seq = [];
let first429;
for (let i = 0; i < 10; i++) {
  const r = await api(base, "/sign-in/email", { email: OWNER_EMAIL, password: `X${i}errada` }, { ip, ipHeader });
  seq.push(r.status); if (r.status === 429 && !first429) first429 = { t: Date.now(), retry: r.retry };
}
console.log("sequência:", seq.join(","), "Retry-After no 1º 429:", first429?.retry);
for (;;) {
  await new Promise((r) => setTimeout(r, 250));
  const r = await api(base, "/sign-in/email", { email: OWNER_EMAIL, password: "Yerrada" }, { ip, ipHeader });
  if (r.status !== 429) { console.log(`liberou ${((Date.now() - first429.t) / 1000).toFixed(2)} s depois do 1º 429 (status ${r.status})`); break; }
}

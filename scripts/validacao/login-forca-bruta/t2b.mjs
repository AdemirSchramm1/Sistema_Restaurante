// Conta de teste local, sem dado real: defina no ambiente OWNER_EMAIL, OWNER_PASSWORD, NOBODY_EMAIL, INVITEE_PASSWORD, BOT_PASSWORD e EMAIL_DOMAIN.
const { OWNER_EMAIL, OWNER_PASSWORD, NOBODY_EMAIL, INVITEE_PASSWORD } = process.env;
// t2b.mjs <base> <origin> <fase>: fase "antes" bloqueia um IP; fase "depois" (após reiniciar a instância) testa de novo.
import { api } from "./lib.mjs";
const [base, origin, fase] = process.argv.slice(2);
process.env.ORIGIN = origin;
const seq = [];
for (let i = 0; i < 5; i++) seq.push((await api(base, "/sign-in/email", { email: OWNER_EMAIL, password: `R${i}errada` }, { ip: "203.0.113.88" })).status);
console.log(fase, seq.join(","));

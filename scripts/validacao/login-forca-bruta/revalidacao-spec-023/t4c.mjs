// Conta de teste local, sem dado real: defina no ambiente OWNER_EMAIL, OWNER_PASSWORD, NOBODY_EMAIL, INVITEE_PASSWORD, BOT_PASSWORD e EMAIL_DOMAIN.
const { OWNER_EMAIL, OWNER_PASSWORD, NOBODY_EMAIL, INVITEE_PASSWORD } = process.env;
// t4c.mjs <base> <origin>: "esqueci a senha" pela tela com a Resend falsa (250 ms): os 3 primeiros
// pedidos para um e-mail com conta (os que mandam e-mail) contra 3 para um e-mail sem conta.
import { action } from "./lib.mjs";
const [base, origin] = process.argv.slice(2);
process.env.ORIGIN = origin;
let ipn = 0; const ip = () => `100.91.0.${++ipn}`;
const a = [], b = [];
for (let i = 0; i < 3; i++) { a.push((await action(base, "reset", { email: OWNER_EMAIL }, { ip: ip() })).ms.toFixed(1)); b.push((await action(base, "reset", { email: `ninguem${i}@${process.env.EMAIL_DOMAIN}` }, { ip: ip() })).ms.toFixed(1)); }
console.log(`com conta (manda e-mail): ${a.join(", ")} ms · sem conta: ${b.join(", ")} ms`);

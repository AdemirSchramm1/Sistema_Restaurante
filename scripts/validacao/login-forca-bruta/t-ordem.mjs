// Conta de teste local, sem dado real: defina no ambiente OWNER_EMAIL, OWNER_PASSWORD, NOBODY_EMAIL, INVITEE_PASSWORD, BOT_PASSWORD e EMAIL_DOMAIN.
const { OWNER_EMAIL, OWNER_PASSWORD, NOBODY_EMAIL, INVITEE_PASSWORD } = process.env;
// t-ordem.mjs <base> <origin> <primeiro: api|tela>: após reiniciar a instância, faz a 1ª requisição pela API ou
// pela tela e depois tenta login com senha errada pela tela; mostra se a resposta é a mensagem ou erro 500.
import { action, api, signinOutcome } from "./lib.mjs";
const [base, origin, first] = process.argv.slice(2);
process.env.ORIGIN = origin;
if (first === "api") await api(base, "/sign-in/email", { email: NOBODY_EMAIL, password: "x1234567" }, { ip: "100.65.0.1" });
const r1 = await action(base, "signin", { email: OWNER_EMAIL, password: "Errada123" }, { ip: "100.65.0.2" });
await api(base, "/sign-in/email", { email: NOBODY_EMAIL, password: "x1234567" }, { ip: "100.65.0.3" });
const r2 = await action(base, "signin", { email: OWNER_EMAIL, password: "Errada123" }, { ip: "100.65.0.4" });
console.log(`1ª requisição pela ${first}: login errado pela tela → ${signinOutcome(r1)}; depois de uma chamada à API → ${signinOutcome(r2)}`);

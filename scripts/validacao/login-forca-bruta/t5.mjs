// Conta de teste local, sem dado real: defina no ambiente OWNER_EMAIL, OWNER_PASSWORD, NOBODY_EMAIL, INVITEE_PASSWORD, BOT_PASSWORD e EMAIL_DOMAIN.
const { OWNER_EMAIL, OWNER_PASSWORD, NOBODY_EMAIL, INVITEE_PASSWORD } = process.env;
// t5.mjs <base> <origin> <rotulo>: entra pela tela e pela API com a senha certa e mostra os Set-Cookie.
import { action, api } from "./lib.mjs";
const [base, origin, label] = process.argv.slice(2);
process.env.ORIGIN = origin;
const r = await action(base, "signin", { email: OWNER_EMAIL, password: OWNER_PASSWORD }, { ip: "100.67.0.1" });
console.log(`${label} | tela (${r.status}, redirect ${r.redirect}):`); r.setCookie.forEach((c) => console.log("   ", c.replace(/=[^;]{12,}/, "=<valor>")));
const a = await api(base, "/sign-in/email", { email: OWNER_EMAIL, password: OWNER_PASSWORD }, { ip: "100.67.0.2" });
console.log(`${label} | API (${a.status}):`); a.setCookie.forEach((c) => console.log("   ", c.replace(/=[^;]{12,}/, "=<valor>")));

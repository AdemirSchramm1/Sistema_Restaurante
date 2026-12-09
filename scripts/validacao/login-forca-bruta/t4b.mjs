// Conta de teste local, sem dado real: defina no ambiente OWNER_EMAIL, OWNER_PASSWORD, NOBODY_EMAIL, INVITEE_PASSWORD, BOT_PASSWORD e EMAIL_DOMAIN.
const { OWNER_EMAIL, OWNER_PASSWORD, NOBODY_EMAIL, INVITEE_PASSWORD } = process.env;
// t4b.mjs <base> <origin>: tempo do "esqueci a senha" com e-mail com conta x sem conta, com o envio pela
// "Resend" falsa (fake-resend.mjs, 250 ms), como em produção, onde o envio é aguardado.
import { action, api } from "./lib.mjs";
const [base, origin] = process.argv.slice(2);
process.env.ORIGIN = origin;
let ipn = 0; const ip = () => `100.66.${(ipn >> 8) & 255}.${ipn++ & 255}`;
const med = (a) => [...a].sort((x, y) => x - y)[a.length >> 1].toFixed(1);
for (const [label, fn] of [["tela", (e) => action(base, "reset", { email: e }, { ip: ip() })], ["API", (e) => api(base, "/request-password-reset", { email: e, redirectTo: "/redefinir-senha" }, { ip: ip() })]]) {
  const a = [], b = [];
  for (let i = 0; i < 30; i++) { a.push((await fn(OWNER_EMAIL)).ms); b.push((await fn(NOBODY_EMAIL)).ms); }
  console.log(`Esqueci a senha pela ${label}: com conta mediana ${med(a)} ms (mín ${Math.min(...a).toFixed(1)}); sem conta mediana ${med(b)} ms (máx ${Math.max(...b).toFixed(1)})`);
}

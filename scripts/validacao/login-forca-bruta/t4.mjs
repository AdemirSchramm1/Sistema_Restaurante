// Conta de teste local, sem dado real: defina no ambiente OWNER_EMAIL, OWNER_PASSWORD, NOBODY_EMAIL, INVITEE_PASSWORD, BOT_PASSWORD e EMAIL_DOMAIN.
const { OWNER_EMAIL, OWNER_PASSWORD, NOBODY_EMAIL, INVITEE_PASSWORD } = process.env;
// t4.mjs <base> <origin>: compara resposta e tempo do login para e-mail com conta (senha errada) e e-mail sem
// conta; idem "esqueci a senha"; e o cadastro com e-mail já usado. Intercalado, 60 de cada.
import { action, api } from "./lib.mjs";
const [base, origin] = process.argv.slice(2);
process.env.ORIGIN = origin;
const N = 60; let ipn = 0; const ip = () => `100.64.${(ipn >> 8) & 255}.${ipn++ & 255}`;
const stats = (a) => { const s = [...a].sort((x, y) => x - y); const avg = a.reduce((x, y) => x + y, 0) / a.length; return `mediana ${s[s.length >> 1].toFixed(1)} ms, média ${avg.toFixed(1)} ms, p10 ${s[Math.floor(s.length * 0.1)].toFixed(1)}, p90 ${s[Math.floor(s.length * 0.9)].toFixed(1)}`; };
const body = (t) => t.replace(/\s+/g, " ").slice(-160);
async function compare(label, fnA, fnB) {
  const a = [], b = []; let ra, rb;
  for (let i = 0; i < 3; i++) { await fnA(); await fnB(); } // aquecimento
  for (let i = 0; i < N; i++) { ra = await fnA(); a.push(ra.ms); rb = await fnB(); b.push(rb.ms); }
  console.log(`\n${label}\n  com conta: ${ra.status} ${stats(a)}\n    resposta: ${body(ra.text)}\n  sem conta: ${rb.status} ${stats(b)}\n    resposta: ${body(rb.text)}`);
}
await compare("Login pela tela", () => action(base, "signin", { email: OWNER_EMAIL, password: "SenhaErrada9" }, { ip: ip() }),
  () => action(base, "signin", { email: NOBODY_EMAIL, password: "SenhaErrada9" }, { ip: ip() }));
await compare("Login pela API", () => api(base, "/sign-in/email", { email: OWNER_EMAIL, password: "SenhaErrada9" }, { ip: ip() }),
  () => api(base, "/sign-in/email", { email: NOBODY_EMAIL, password: "SenhaErrada9" }, { ip: ip() }));
await compare("Esqueci a senha pela tela", () => action(base, "reset", { email: OWNER_EMAIL }, { ip: ip() }),
  () => action(base, "reset", { email: NOBODY_EMAIL }, { ip: ip() }));
await compare("Esqueci a senha pela API", () => api(base, "/request-password-reset", { email: OWNER_EMAIL, redirectTo: "/redefinir-senha" }, { ip: ip() }),
  () => api(base, "/request-password-reset", { email: NOBODY_EMAIL, redirectTo: "/redefinir-senha" }, { ip: ip() }));
const r1 = await action(base, "signup", { email: OWNER_EMAIL, restaurantName: "Outro Restaurante", password: process.env.BOT_PASSWORD }, { ip: ip() });
console.log(`\nCadastro pela tela com e-mail que já tem conta: ${r1.status} ${body(r1.text)}`);
const r2 = await api(base, "/sign-up/email", { email: OWNER_EMAIL, name: "X", password: process.env.BOT_PASSWORD }, { ip: ip() });
console.log(`Cadastro pela API com e-mail que já tem conta: ${r2.status} ${body(r2.text)}`);

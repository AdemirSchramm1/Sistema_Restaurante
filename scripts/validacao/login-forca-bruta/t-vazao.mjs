// Conta de teste local, sem dado real: defina no ambiente OWNER_EMAIL, OWNER_PASSWORD, NOBODY_EMAIL, INVITEE_PASSWORD, BOT_PASSWORD e EMAIL_DOMAIN.
const { OWNER_EMAIL, OWNER_PASSWORD, NOBODY_EMAIL, INVITEE_PASSWORD } = process.env;
// t-vazao.mjs <base> <origin> <paralelo> <segundos>: quantas senhas erradas por segundo uma única máquina
// consegue testar pela tela, numa só instância, com N conexões em paralelo e o mesmo IP.
import { action, signinOutcome } from "./lib.mjs";
const [base, origin, par = "16", secs = "10"] = process.argv.slice(2);
process.env.ORIGIN = origin;
const end = Date.now() + Number(secs) * 1000; const count = {};
await Promise.all(Array.from({ length: Number(par) }, async (_, w) => {
  for (let i = 0; Date.now() < end; i++) { const o = signinOutcome(await action(base, "signin", { email: OWNER_EMAIL, password: `P${w}-${i}x` }, { ip: "203.0.113.5" })); count[o] = (count[o] ?? 0) + 1; }
}));
const total = Object.values(count).reduce((a, b) => a + b, 0);
console.log(`${par} em paralelo, ${secs} s: ${JSON.stringify(count)} → ${(total / Number(secs)).toFixed(0)} tentativas/s ≈ ${Math.round((total / Number(secs)) * 86400).toLocaleString("pt-BR")} por dia`);

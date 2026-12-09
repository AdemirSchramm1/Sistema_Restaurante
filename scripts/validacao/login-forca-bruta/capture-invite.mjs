// Conta de teste local, sem dado real: defina no ambiente OWNER_EMAIL, OWNER_PASSWORD, NOBODY_EMAIL, INVITEE_PASSWORD, BOT_PASSWORD e EMAIL_DOMAIN.
const { OWNER_EMAIL, OWNER_PASSWORD, NOBODY_EMAIL, INVITEE_PASSWORD } = process.env;
// capture-invite.mjs <base> <out-dir> <email-convidado>: a dona entra, convida uma pessoa, lê o link do
// e-mail gravado em .mail e captura (sem enviar) a ação "Aceitar convite".
import { chromium } from "@playwright/test";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
const [base, out, invitee] = process.argv.slice(2);
const browser = await chromium.launch();
const ctx = await browser.newContext({ baseURL: base });
const page = await ctx.newPage();
await page.goto("/entrar");
await page.fill("#email", OWNER_EMAIL); await page.fill("#password", OWNER_PASSWORD);
await page.click("button[type=submit]"); await page.waitForURL((u) => !u.pathname.startsWith("/entrar"));
await page.goto("/equipe");
const form = page.getByRole("form", { name: "Convidar pessoa" });
await form.getByLabel("E-mail").fill(invitee);
await form.getByRole("button", { name: "Enviar convite" }).click();
await page.getByText("Convite enviado.").waitFor();
const mails = readdirSync(".mail").sort().map((f) => JSON.parse(readFileSync(`.mail/${f}`, "utf8")));
const link = mails.filter((m) => m.to === invitee).at(-1).text.match(/https?:\/\/\S+\/convite\/\S+/)[0];
const p2 = await (await browser.newContext({ baseURL: base })).newPage();
await p2.goto(new URL(link).pathname);
let captured;
await p2.route("**/convite/**", (route) => {
  const r = route.request();
  if (r.method() === "POST") { captured = { url: r.url(), headers: r.headers(), body: r.postData() }; return route.abort(); }
  return route.continue();
});
await p2.fill("#name", "Pessoa Convidada"); await p2.fill("#password", INVITEE_PASSWORD);
await p2.click("button[type=submit]"); await p2.waitForTimeout(1500);
writeFileSync(`${out}/accept.json`, JSON.stringify(captured, null, 1));
console.log("link", link, "acao", captured?.headers["next-action"]);
await browser.close();

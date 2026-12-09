// Conta de teste local, sem dado real: defina no ambiente OWNER_EMAIL, OWNER_PASSWORD, NOBODY_EMAIL, INVITEE_PASSWORD, BOT_PASSWORD e EMAIL_DOMAIN.
const { OWNER_EMAIL, OWNER_PASSWORD, NOBODY_EMAIL, INVITEE_PASSWORD } = process.env;
// capture.mjs <base> <out-dir>: cria a conta dona (OWNER_EMAIL) pelo formulário e grava as
// requisições das ações de servidor (cadastro, login, esqueci a senha) para reenvio por fetch.
import { chromium } from "@playwright/test";
import { writeFileSync } from "node:fs";
const [base, out] = process.argv.slice(2);
const browser = await chromium.launch();
async function grab(path, fill, name) {
  const ctx = await browser.newContext({ baseURL: base });
  const page = await ctx.newPage();
  await page.goto(path);
  let captured;
  page.on("request", (r) => { if (r.method() === "POST" && r.headers()["next-action"]) captured ??= { url: r.url(), headers: r.headers(), body: r.postData() }; });
  await fill(page);
  await page.waitForTimeout(2500);
  writeFileSync(`${out}/${name}.json`, JSON.stringify(captured, null, 1));
  console.log(name, captured?.headers["next-action"], page.url());
  await ctx.close();
}
await grab("/criar-conta", async (p) => {
  await p.fill("#restaurantName", "Restaurante Teste"); await p.fill("#userName", "Dono Teste");
  await p.fill("#email", OWNER_EMAIL); await p.fill("#password", OWNER_PASSWORD);
  await p.click("button[type=submit]");
}, "signup");
await grab("/entrar", async (p) => {
  await p.fill("#email", OWNER_EMAIL); await p.fill("#password", "SenhaErrada000");
  await p.click("button[type=submit]");
}, "signin");
await grab("/recuperar-senha", async (p) => {
  await p.fill("#email", OWNER_EMAIL); await p.click("button[type=submit]");
}, "reset");
await browser.close();

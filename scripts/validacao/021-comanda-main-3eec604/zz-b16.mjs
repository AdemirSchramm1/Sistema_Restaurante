// Conta de teste local, sem dado real: defina no ambiente OWNER_EMAIL, OWNER_PASSWORD, NOBODY_EMAIL, INVITEE_PASSWORD, BOT_PASSWORD e EMAIL_DOMAIN.
const { OWNER_EMAIL, OWNER_PASSWORD, NOBODY_EMAIL, INVITEE_PASSWORD } = process.env;
import { chromium, devices } from "@playwright/test"; import { readFileSync } from "node:fs";
const B = "http://localhost:3000"; const s = JSON.parse(readFileSync("/tmp/seedC.json", "utf8"));
const b = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] });
const txt = async (p, sel = "main") => (await p.locator(sel).first().innerText()).replace(/\s+/g, " ").slice(0, 400);
const banner = async (p) => (await p.getByText(/modo Comanda e ainda não tem comandas/).count()) > 0;
// 1. Conta nova pela tela
{ const p = await (await b.newContext({ baseURL: B, locale: "pt-BR" })).newPage();
  await p.goto("/criar-conta"); const id = Date.now();
  await p.fill("#restaurantName", `Novo ${id}`); await p.fill("#userName", "Dono"); await p.fill("#email", `novo${id}@${process.env.EMAIL_DOMAIN}`);
  await p.locator("input[name=password]").fill(OWNER_PASSWORD); if (await p.locator("input[name=confirmPassword]").count()) await p.locator("input[name=confirmPassword]").fill(OWNER_PASSWORD);
  await p.getByRole("button", { name: /Criar/ }).click(); await p.waitForURL((u) => !u.pathname.startsWith("/criar-conta"), { timeout: 20000 });
  console.log("1. conta nova → ", p.url(), "| aviso:", await banner(p));
  console.log("   texto do aviso:", await p.getByText(/modo Comanda e ainda/).first().innerText().catch(() => "-"));
  for (const path of ["/caixa", "/pedidos/lancar", "/pedidos/comandas"]) { await p.goto(path); console.log(`   ${path} aviso: ${await banner(p)}`); }
  console.log("NOVO", `Novo ${id}`); }
// 2. Garçom no restaurante C (modo Comanda, sem comandas)
{ const ctx = await b.newContext({ baseURL: B, locale: "pt-BR" }); const ck = readFileSync("/tmp/val/C-WAITER.cookie", "utf8").trim(); const n = ck.split("=")[0];
  await ctx.addCookies([{ name: n, value: ck.slice(n.length + 1), url: B }]); const p = await ctx.newPage();
  await p.goto("/pedidos/lancar"); console.log("2. garçom: aviso:", await banner(p));
  await p.getByRole("list", { name: "Mesas" }).getByRole("link", { name: /Mesa 12/ }).click();
  await p.getByRole("button", { name: "Lista" }).click(); await p.getByRole("button", { name: "Mais um Água", exact: true }).click();
  await p.getByRole("button", { name: /^Carrinho ·/ }).click(); await p.getByRole("button", { name: "Enviar pedido" }).click();
  const step = p.getByRole("dialog", { name: "Leia a comanda do cliente" }); await step.waitFor();
  await p.waitForTimeout(1500); console.log("   etapa:", await txt(p, '[role=dialog][aria-label="Leia a comanda do cliente"]'));
  await step.getByLabel("Número da comanda").fill("45"); await step.getByRole("button", { name: "Usar o número" }).click(); await p.waitForTimeout(1500);
  console.log("   número 45:", await txt(p, '[role=dialog][aria-label="Leia a comanda do cliente"]')); }
// 3. Tablet
{ const p = await (await b.newContext({ ...devices["Galaxy Tab S4 landscape"], baseURL: B, locale: "pt-BR" })).newPage();
  await p.goto(s.tabletPath); await p.getByRole("region", { name: "Boas-vindas" }).getByRole("button", { name: "Ver o cardápio" }).click();
  await p.getByRole("button", { name: "Pôr Água no carrinho" }).click().catch(async () => { await p.getByRole("button", { name: /Água/ }).first().click(); });
  await p.getByRole("button", { name: /^Ver pedido/ }).click().catch(() => {}); await p.locator("main").getByRole("button", { name: "Enviar pedido" }).click();
  await p.waitForTimeout(2000); console.log("3. tablet:", await txt(p, '[role=dialog]')); }
// 4. Celular com o QR da mesa
{ const p = await (await b.newContext({ ...devices["iPhone 13"], baseURL: B, locale: "pt-BR" })).newPage();
  await p.goto(s.qrPath); await p.waitForTimeout(1000); console.log("4. celular QR da mesa:", p.url(), "|", await txt(p, "body")); }
await b.close();

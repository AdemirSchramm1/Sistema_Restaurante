// Cria um restaurante novo pela tela /criar-conta, confirma o e-mail pelo link (spec 025) e imprime o
// cookie da sessão do gerente. O app precisa rodar com MAILER=file (o link é lido de MAIL_DIR).
// Uso: node scripts/perf/session-cookie.mjs > /tmp/cookie.txt   (BASE_URL muda o endereço do app)
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "@playwright/test";

const MAIL_DIR = process.env.MAIL_DIR ?? ".mail";

async function confirmationPath(to) {
  for (let i = 0; i < 40; i++) {
    for (const f of (await readdir(MAIL_DIR).catch(() => [])).sort().reverse()) {
      const m = JSON.parse(await readFile(path.join(MAIL_DIR, f), "utf8"));
      const link = m.to === to && /https?:\/\/\S+\/api\/auth\/verify-email\?\S+/.exec(m.text)?.[0];
      if (link) return new URL(link).pathname + new URL(link).search;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`sem link de confirmação para ${to} em ${MAIL_DIR}`);
}

const baseURL = process.env.BASE_URL ?? "http://localhost:3000";
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await page.goto("/criar-conta");
  await page.getByLabel("Nome do restaurante").fill("Restaurante Medida");
  await page.getByLabel("Seu nome").fill("Gerente");
  const email = `medida-${Date.now()}@teste.com.br`;
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("senha-forte-123");
  await page.getByRole("button", { name: "Criar conta" }).click();
  await page.getByRole("heading", { name: "Confira seu e-mail" }).waitFor();
  await page.goto(await confirmationPath(email));
  await page.waitForURL(/\/estoque\/itens/);
  const cookies = await context.cookies();
  console.log(cookies.map((c) => `${c.name}=${c.value}`).join("; "));
} finally {
  await browser.close();
}

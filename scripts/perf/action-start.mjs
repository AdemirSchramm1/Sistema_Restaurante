// "Começar preparo" na cozinha (spec 020): clique até o pedido mudar de coluna e até o servidor
// responder; consultas e bytes da resposta. Precisa de log_statement = all (veja 04-desempenho.md).
// Uso: node scripts/perf/action-start.mjs <base> <arquivo do cookie> [CPU 4x = 4]
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
const [base, cookieFile, rate = "1"] = process.argv.slice(2);
const cookie = readFileSync(cookieFile, "utf8").trim();
const name = cookie.split("=")[0];
const browser = await chromium.launch();
const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1400, height: 900 } });
await ctx.addCookies([{ name, value: cookie.slice(name.length + 1), url: base }]);
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
await cdp.send("Emulation.setCPUThrottlingRate", { rate: Number(rate) });
await page.goto("/pedidos/cozinha");
const out = [];
for (let i = 0; i < 5; i++) {
  await page.waitForTimeout(400);
  const form = page.locator('[aria-label^="Começar preparo do pedido"]').first();
  const label = await form.getAttribute("aria-label");
  const btn = form.getByRole("button").first().or(form).first();
  const num = label.match(/(\d+)$/)[1];
  let bytes = 0;
  const onR = async (r) => {
    if (r.request().method() === "POST") {
      try {
        bytes += (await r.body()).length;
      } catch {}
    }
  };
  page.on("response", onR);
  const since = new Date().toISOString();
  const answered = page.waitForResponse((r) => r.request().method() === "POST", { timeout: 20000 });
  const t0 = Date.now();
  await btn.click();
  await page.locator(`[aria-label="Pronto: pedido ${num}"]`).first().waitFor({ timeout: 15000 });
  const ms = Date.now() - t0;
  await (await answered).finished();
  const serverMs = Date.now() - t0;
  await page.waitForTimeout(700);
  page.off("response", onR);
  const logs = spawnSync("docker", ["logs", "--since", since, "sistema_restaurante-db-1"], {
    encoding: "utf8",
    maxBuffer: 1e9,
  });
  const q = `${logs.stdout}${logs.stderr}`
    .split("\n")
    .filter((l) => /LOG: {2}(statement|execute)/.test(l)).length;
  out.push({ ms, serverMs, q, kB: +(bytes / 1024).toFixed(1) });
}
console.log(base, "cpu x" + rate, JSON.stringify(out));
await browser.close();

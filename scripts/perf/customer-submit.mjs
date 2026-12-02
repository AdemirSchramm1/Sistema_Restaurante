// Envio do pedido pelo QR code num celular (Pixel 7): Confirmar até "Pedido enviado"; consultas;
// LCP do cardápio. Uso: node scripts/perf/customer-submit.mjs <base> [CPU 4x = 4]
import { chromium, devices } from "@playwright/test";
import { execFileSync, spawnSync } from "node:child_process";
const [base, rate = "1"] = process.argv.slice(2);
const sql = (q) =>
  execFileSync("docker", [
    "exec",
    "sistema_restaurante-db-1",
    "psql",
    "-U",
    "postgres",
    "-d",
    "restaurante",
    "-AtF|",
    "-c",
    q,
  ])
    .toString()
    .trim();
const [table, token] = sql(
  "select name, qr_token from dining_tables where active order by name desc limit 1",
).split("|");
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices["Pixel 7"], baseURL: base });
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
await cdp.send("Emulation.setCPUThrottlingRate", { rate: Number(rate) });
const resp = [];
page.on("requestfinished", async (r) => {
  const s = await r.sizes().catch(() => null);
  if (!s) return;
  resp.push({
    url: r.url(),
    type: r.resourceType(),
    size: s.responseBodySize,
    transfer: s.responseBodySize + s.responseHeadersSize,
  });
});
await page.goto(`/m/${token}`);
await page.getByRole("heading", { name: `Mesa ${table}` }).waitFor();
await page.waitForLoadState("networkidle");
const lcp = await page.evaluate(
  () =>
    new Promise((r) =>
      new PerformanceObserver((l) => r(Math.round(l.getEntries().at(-1).startTime))).observe({
        type: "largest-contentful-paint",
        buffered: true,
      }),
    ),
);
const by = {};
for (const r of resp) {
  by[r.type] = by[r.type] ?? { n: 0, kB: 0 };
  by[r.type].n++;
  by[r.type].kB += r.size / 1024;
}
for (const k in by) by[k].kB = +by[k].kB.toFixed(1);
const times = [],
  qs = [];
for (let i = 0; i < 4; i++) {
  const add = page.getByRole("button", { name: /^Pôr .* no carrinho$/ });
  for (let k = 0; k < 3; k++) {
    await add.nth(k * 2).click();
    const addBtn = page.getByRole("button", { name: "Adicionar ao pedido" });
    await addBtn
      .waitFor({ timeout: 2000 })
      .then(() => addBtn.click())
      .catch(() => {});
  }
  await page.getByRole("button", { name: /^Ver pedido/ }).click();
  await page.getByRole("button", { name: "Enviar pedido" }).click();
  const dialog = page.getByRole("dialog", { name: "Confira o pedido" });
  await dialog.waitFor();
  const before = await page
    .getByRole("status")
    .filter({ hasText: "Pedido enviado" })
    .first()
    .textContent()
    .catch(() => "");
  const since = new Date().toISOString();
  const s = Date.now();
  await dialog.getByRole("button", { name: "Confirmar" }).click();
  await page.waitForFunction(
    (b) =>
      [...document.querySelectorAll("[role=status]")].some(
        (e) => e.textContent.includes("Pedido enviado") && e.textContent !== b,
      ),
    before,
    { timeout: 20000 },
  );
  times.push(Date.now() - s);
  await page.waitForTimeout(800);
  const logs = spawnSync("docker", ["logs", "--since", since, "sistema_restaurante-db-1"], {
    encoding: "utf8",
    maxBuffer: 1e9,
  });
  qs.push(
    `${logs.stdout}${logs.stderr}`.split("\n").filter((l) => /LOG: {2}(statement|execute)/.test(l)).length,
  );
  const close = page.getByRole("button", { name: /^(Fechar|OK|Entendi)/ }).first();
  if (await close.isVisible().catch(() => false)) await close.click();
}
console.log(JSON.stringify({ base, cpu: rate, lcp, recursos: by, envioMs: times, consultas: qs }));
await browser.close();

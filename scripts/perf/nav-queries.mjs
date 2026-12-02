// Consultas e bytes de uma navegação dentro de (app) (itens -> grupos): mostra que o casco não
// roda de novo. Uso: node scripts/perf/nav-queries.mjs <base> <arquivo do cookie>
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
const [base, cookieFile] = process.argv.slice(2);
const cookie = readFileSync(cookieFile, "utf8").trim();
const name = cookie.split("=")[0];
const browser = await chromium.launch();
const ctx = await browser.newContext({ baseURL: base });
await ctx.addCookies([{ name, value: cookie.slice(name.length + 1), url: base }]);
const page = await ctx.newPage();
await page.goto("/estoque/itens");
await page.waitForTimeout(500);
let bytes = 0;
page.on("response", async (r) => {
  if (r.request().headers()["rsc"]) bytes += (await r.body()).length;
});
const since = new Date().toISOString();
await page.getByRole("navigation").getByRole("link", { name: "Grupos", exact: true }).first().click();
await page.waitForURL(/grupos/);
await page.waitForTimeout(900);
const logs = spawnSync("docker", ["logs", "--since", since, "sistema_restaurante-db-1"], {
  encoding: "utf8",
  maxBuffer: 1e9,
});
const qs = `${logs.stdout}${logs.stderr}`
  .split("\n")
  .filter((l) => /LOG: {2}(statement|execute)/.test(l))
  .map((l) => l.replace(/^.*?: /, "").slice(0, 70));
console.log(`navegação itens->grupos: ${qs.length} consultas, RSC ${(bytes / 1024).toFixed(1)} kB`);
console.log(qs.join("\n"));
await browser.close();

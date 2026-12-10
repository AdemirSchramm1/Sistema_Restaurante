// Pega o endereço /m/{token} da Mesa 12 pela folha de QR do gerente. Uso: node qr.mjs <cookie-file> [base]
import { createRequire } from "node:module"; const { chromium } = createRequire(import.meta.url)("playwright"); import { readFileSync } from "node:fs";
const [cookieFile, base = "http://localhost:3000"] = process.argv.slice(2);
const [name, value] = readFileSync(cookieFile, "utf8").trim().split(/=(.*)/s);
const b = await chromium.launch(); const ctx = await b.newContext();
await ctx.addCookies([{ name, value, url: base }]);
const p = await ctx.newPage();
await p.goto(base + "/pedidos/mesas/imprimir");
const hrefs = await p.$$eval("a", (as) => as.map((a) => a.href).filter((h) => h.includes("/m/")));
const html = await p.content(); const m = html.match(/https?:\/\/[^"'<\s]*\/m\/[A-Za-z0-9_-]+/);
console.log(hrefs[0] ?? (m && m[0]) ?? "nada");
await b.close();

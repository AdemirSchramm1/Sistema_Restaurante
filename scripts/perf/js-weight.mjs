// JS de cada tela: bytes transferidos e sem compressão, e os maiores arquivos.
// Uso: node scripts/perf/js-weight.mjs <base> <arquivo do cookie> <tela>...
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
const [base, cookieFile, ...paths] = process.argv.slice(2);
const cookie = readFileSync(cookieFile, "utf8").trim();
const name = cookie.split("=")[0];
const browser = await chromium.launch();
const ctx = await browser.newContext({ baseURL: base });
await ctx.addCookies([{ name, value: cookie.slice(name.length + 1), url: base }]);
const all = new Map();
for (const p of paths) {
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Network.enable");
  const reqs = new Map();
  let enc = 0,
    dec = 0;
  const files = [];
  cdp.on("Network.responseReceived", (e) => {
    if (e.type === "Script") reqs.set(e.requestId, e.response.url);
  });
  cdp.on("Network.dataReceived", (e) => {
    if (reqs.has(e.requestId)) dec += e.dataLength;
  });
  cdp.on("Network.loadingFinished", (e) => {
    if (reqs.has(e.requestId)) {
      enc += e.encodedDataLength;
      files.push(reqs.get(e.requestId).split("/").pop());
    }
  });
  await page.goto(p, { waitUntil: "networkidle" });
  for (const f of files) all.set(f, (all.get(f) ?? 0) + 1);
  console.log(
    `${p.padEnd(26)} JS ${files.length} arquivos · ${(dec / 1024).toFixed(0)} kB sem compressão · ${(enc / 1024).toFixed(0)} kB transferidos`,
  );
  await page.close();
}
await browser.close();

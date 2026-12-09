import { chromium } from "/home/user/Sistema_Restaurante/node_modules/@playwright/test/index.mjs";
import { readFileSync } from "node:fs";
const base = "http://localhost:3000";
const cookie = readFileSync("/tmp/cookie.txt", "utf8").trim();
const browser = await chromium.launch();
const ctx = await browser.newContext({ baseURL: base });
const name = cookie.split("=")[0];
await ctx.addCookies([{ name, value: cookie.slice(name.length + 1), url: base }]);
const out = {};
for (const path of ["/caixa", "/pedidos/cozinha"]) {
  const p = await ctx.newPage();
  const ev = [];
  let t0;
  p.on("request", (r) => {
    if (r.url().includes("/api/tela/carimbo")) ev.push(["c", Date.now() - t0]);
    else if (r.method() === "POST") ev.push(["T", Date.now() - t0]);
  });
  t0 = Date.now();
  await p.goto(path);
  out[path] = ev;
}
await new Promise((r) => setTimeout(r, 150000));
for (const [k, ev] of Object.entries(out)) console.log(k, "telas inteiras em (s):", ev.filter((e) => e[0] === "T").map((e) => (e[1] / 1000).toFixed(1)).join(", "), "| carimbos:", ev.filter((e) => e[0] === "c").length);
await browser.close();

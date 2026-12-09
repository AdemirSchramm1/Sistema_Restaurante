import { chromium } from "@playwright/test"; import { readFileSync, writeFileSync } from "node:fs";
const B = "http://localhost:3000"; const ck = readFileSync("/tmp/val/A-MANAGER.cookie", "utf8").trim(); const n = ck.split("=")[0];
const b = await chromium.launch(); const ctx = await b.newContext({ baseURL: B, viewport: { width: 320, height: 640 }, locale: "pt-BR" });
await ctx.addCookies([{ name: n, value: ck.slice(n.length + 1), url: B }]); const p = await ctx.newPage();
await p.goto("/pedidos/comandas/imprimir?de=45&ate=48");
const m = await p.evaluate(() => ({ scrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth,
  xs: [...document.querySelectorAll(".qr-sheet > li")].map((li) => { const r = li.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.width)]; }),
  qr: [...document.querySelectorAll(".qr-card [role=img]")].map((e) => Math.round(e.getBoundingClientRect().width)) }));
console.log("320 px:", JSON.stringify(m));
await p.screenshot({ path: "/tmp/val/b26-320.png", fullPage: true });
await p.emulateMedia({ media: "print" });
await p.pdf({ path: "/tmp/val/b26-a4.pdf", format: "A4" });
await p.pdf({ path: "/tmp/val/b26-80mm.pdf", width: "80mm", height: "200mm" });
await b.close();

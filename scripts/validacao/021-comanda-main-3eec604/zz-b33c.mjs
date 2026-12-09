import { chromium } from "@playwright/test"; import { readFileSync } from "node:fs";
const ck = readFileSync("/tmp/val/A-CASHIER.cookie", "utf8").trim(); const n = ck.split("=")[0]; const base = "http://localhost:3000";
for (const name of ["NotAllowedError", "NotReadableError", "NotSupportedError"]) {
  const b = await chromium.launch(); const ctx = await b.newContext({ baseURL: base, locale: "pt-BR" });
  await ctx.addInitScript((nm) => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("x", nm)); }, name);
  await ctx.addCookies([{ name: n, value: ck.slice(n.length + 1), url: base }]); const p = await ctx.newPage();
  await p.goto("/caixa"); await p.waitForLoadState("networkidle"); await p.getByRole("button", { name: "Câmera" }).click(); await p.waitForTimeout(2000);
  console.log(name, "→", (await p.locator("main").innerText()).match(/Não foi possível usar a câmera[^\n]*/)?.[0]); await b.close();
}

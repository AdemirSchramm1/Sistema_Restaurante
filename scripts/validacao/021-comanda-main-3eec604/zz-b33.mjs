import { chromium } from "@playwright/test"; import { readFileSync } from "node:fs";
const B = "http://localhost:3000"; const ck = readFileSync("/tmp/val/A-MANAGER.cookie", "utf8").trim(); const n = ck.split("=")[0];
const launch = (video) => chromium.launch({ headless: !process.env.HEADED, args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", ...(video ? [`--use-file-for-fake-video-capture=${video}`] : [])] });
async function page(b, init) {
  const ctx = await b.newContext({ baseURL: B, locale: "pt-BR" }); await ctx.addCookies([{ name: n, value: ck.slice(n.length + 1), url: B }]);
  await ctx.addInitScript(() => { window.__tracks = []; const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (c) => { const s = await g(c); window.__tracks.push(...s.getTracks()); return s; }; });
  if (init) await ctx.addInitScript(init);
  const p = await ctx.newPage(); await p.goto("/caixa"); await p.waitForLoadState("networkidle"); return { ctx, p };
}
const states = (p) => p.evaluate(() => window.__tracks.map((t) => t.readyState).join(","));
const b = await launch();
{ const { p } = await page(b); await p.getByRole("button", { name: "Câmera" }).click(); await p.waitForTimeout(1500);
  console.log("a) aberta:", await states(p));
  await p.getByRole("link", { name: /Vendas/ }).first().click(); await p.waitForURL(/vendas/); await p.waitForTimeout(500);
  console.log("   saiu da tela (navegação para /vendas):", await states(p)); }
{ const { ctx, p } = await page(b); await p.getByRole("button", { name: "Câmera" }).click(); await p.waitForTimeout(1500);
  const vis = (v) => p.evaluate((v) => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => v }); document.dispatchEvent(new Event("visibilitychange")); }, v);
  await vis("hidden"); await p.waitForTimeout(800);
  console.log("b) aba escondida (visibilitychange emulado): visibilidade", await p.evaluate(() => document.visibilityState), "faixas:", await states(p));
  await vis("visible"); await p.waitForTimeout(2000);
  console.log("   voltou à aba: visibilidade", await p.evaluate(() => document.visibilityState), "faixas:", await states(p)); }
// d) erro em todo quadro
{ const { p } = await page(b, () => { CanvasRenderingContext2D.prototype.getImageData = function () { throw new Error("quadro com erro"); }; });
  await p.getByRole("button", { name: "Câmera" }).click(); const t0 = Date.now();
  await p.getByRole("alert").filter({ hasText: /câmera/ }).waitFor({ timeout: 15000 });
  console.log(`d) erro em todos os quadros: mensagem depois de ${Date.now() - t0} ms: "${await p.getByRole("alert").filter({ hasText: /câmera/ }).innerText()}" faixas: ${await states(p)}`); }
await b.close();
const b2 = await launch("/tmp/val/card46.y4m");
{ const { p } = await page(b2); await p.getByRole("button", { name: "Câmera" }).click();
  await p.waitForFunction(() => window.__tracks.length && window.__tracks.every((t) => t.readyState === "ended"), null, { timeout: 15000 }); await p.waitForTimeout(800);
  console.log("c) depois da leitura:", p.url().replace(B, ""), "faixas:", await states(p), "| tela:", (await p.locator("main").innerText()).replace(/\s+/g, " ").slice(0, 160)); }
// e) erro em 2 de cada 3 quadros: a leitura continua e lê
{ const { p } = await page(b2, () => { let i = 0; const g = CanvasRenderingContext2D.prototype.getImageData; CanvasRenderingContext2D.prototype.getImageData = function (...a) { if (i++ % 3 !== 2) throw new Error("x"); return g.apply(this, a); }; });
  await p.getByRole("button", { name: "Câmera" }).click(); const t0 = Date.now();
  await p.waitForFunction(() => window.__tracks.length && window.__tracks.every((t) => t.readyState === "ended"), null, { timeout: 15000 });
  console.log(`e) erro em 2 de 3 quadros: leu em ${Date.now() - t0} ms, faixas: ${await states(p)}`); }
await b2.close();

import { chromium } from "/home/user/Sistema_Restaurante/node_modules/@playwright/test/index.mjs";
import pg from "/home/user/Sistema_Restaurante/node_modules/pg/lib/index.js";
import { readFileSync } from "node:fs";
export const base = "http://localhost:3000";
export const cookie = readFileSync("/tmp/cookie.txt", "utf8").trim();
export const db = new pg.Client({ connectionString: "postgres://postgres:postgres@localhost:5432/restaurante" });
await db.connect();
export const q = async (s, p = []) => (await db.query(s, p)).rows;
export const browser = await chromium.launch();
/** Cada aba num contexto próprio com o mesmo cookie (o mesmo gerente, duas abas). */
export async function tab(path) {
  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1300, height: 900 } });
  const n = cookie.split("=")[0];
  await ctx.addCookies([{ name: n, value: cookie.slice(n.length + 1), url: base }]);
  const p = await ctx.newPage();
  p.ev = [];
  p.on("response", async (r) => {
    const t = Date.now();
    if (r.url().includes("/api/tela/carimbo")) {
      let body = ""; try { body = await r.text(); } catch {}
      p.ev.push({ t, k: "carimbo", v: body, bytes: body.length });
    } else if (r.request().method() === "POST" && r.request().headers()["next-action"]) p.ev.push({ t, k: "POST" });
  });
  if (path) await p.goto(path);
  return p;
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Espera a condição na aba que observa; devolve segundos desde t0 e o que o carimbo fez. */
export async function observe(p, t0, fn, arg, label) {
  const r = await p.waitForFunction(fn, arg, { timeout: process.env.OBS_TIMEOUT ? +process.env.OBS_TIMEOUT : 90000, polling: 100 }).then(() => (Date.now() - t0) / 1000).catch(() => null);
  const after = p.ev.filter((e) => e.k === "carimbo" && e.t >= t0);
  const before = p.ev.filter((e) => e.k === "carimbo" && e.t < t0).at(-1);
  const firstDiff = after.find((e) => e.v !== before?.v);
  const posts = p.ev.filter((e) => e.k === "POST" && e.t >= t0).map((e) => ((e.t - t0) / 1000).toFixed(1));
  const out = { label, segundos: r, carimboMudouEm: firstDiff ? ((firstDiff.t - t0) / 1000).toFixed(1) : "não mudou", carimbosDepois: after.length, telaInteiraEm: posts.slice(0, 3), bytes: [...new Set(after.map((e) => e.bytes))] };
  console.log(JSON.stringify(out));
  return out;
}
export const has = (t) => document.body.innerText.includes(t);
export const hasNot = (t) => !document.body.innerText.includes(t);

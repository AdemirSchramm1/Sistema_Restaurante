// lib.mjs: reenvia uma ação de servidor capturada (capture.mjs) trocando campos do formulário,
// e chama a API HTTP do Better Auth (/api/auth/*). ip: valor de X-Sim-Ip (balanceador) ou de
// X-Forwarded-For (servidor direto, sem balanceador).
import { readFileSync } from "node:fs";
const dir = new URL(".", import.meta.url).pathname;
function parse(name) {
  const c = JSON.parse(readFileSync(`${dir}/${name}.json`, "utf8"));
  const b = c.headers["content-type"].split("boundary=")[1];
  const parts = c.body.split(`--${b}`).slice(1, -1).map((p) => {
    const m = p.match(/name="([^"]+)"\r\n\r\n([\s\S]*)\r\n$/);
    return [m[1], m[2]];
  });
  return { c, parts, path: new URL(c.url).pathname };
}
const cache = {};
export async function action(base, name, fields = {}, { ip, ipHeader = "x-sim-ip", path, cookie } = {}) {
  const { c, parts, path: p0 } = (cache[name] ??= parse(name));
  const fd = new FormData();
  for (const [k, v] of parts) { const f = k.replace(/^_1_/, ""); fd.append(k, f in fields ? fields[f] : v); }
  const h = { "next-action": c.headers["next-action"], "next-router-state-tree": c.headers["next-router-state-tree"], accept: "text/x-component", origin: base };
  if (ip) h[ipHeader] = ip;
  if (cookie) h.cookie = cookie;
  const t0 = performance.now();
  const r = await fetch(base + (path ?? p0), { method: "POST", headers: h, body: fd, redirect: "manual" });
  const text = await r.text();
  return { status: r.status, ms: performance.now() - t0, text, redirect: r.headers.get("x-action-redirect"), backend: r.headers.get("x-backend"), setCookie: r.headers.getSetCookie() };
}
export async function api(base, path, body, { ip, ipHeader = "x-sim-ip" } = {}) {
  const h = { "content-type": "application/json", origin: process.env.ORIGIN ?? base };
  if (ip) h[ipHeader] = ip;
  const t0 = performance.now();
  const r = await fetch(`${base}/api/auth${path}`, { method: "POST", headers: h, body: JSON.stringify(body), redirect: "manual" });
  const text = await r.text();
  return { status: r.status, ms: performance.now() - t0, text, retry: r.headers.get("x-retry-after"), backend: r.headers.get("x-backend"), setCookie: r.headers.getSetCookie() };
}
export function signinOutcome(r) {
  if (r.status === 429) return "429";
  if (r.redirect || r.status === 303) return "ENTROU";
  if (r.text.includes("E-mail ou senha incorretos")) return "recusa";
  const m = r.text.match(/Muitas tentativas[^"]*/); if (m) return `espera: "${m[0]}"`;
  return `outro(${r.status}:${r.text.slice(0, 60).replace(/\s+/g, " ")})`;
}
export function summarize(list) {
  const out = []; let cur;
  list.forEach((o, i) => { if (cur && cur.o === o) cur.to = i + 1; else out.push((cur = { o, from: i + 1, to: i + 1 })); });
  return out.map((s) => `${s.from}-${s.to}: ${s.o}`).join(" | ");
}

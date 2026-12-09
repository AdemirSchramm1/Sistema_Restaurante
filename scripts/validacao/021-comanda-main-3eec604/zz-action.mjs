// Chama uma Server Action (prev, FormData) como o navegador. Uso: node zz-action.mjs <cookieFile|-> <path> <actionId> k=v ...
import { readFileSync } from "node:fs";
const [cookieFile, path, id, ...kv] = process.argv.slice(2);
const base = process.env.BASE_URL ?? "http://localhost:3000";
const fd = new FormData();
for (const p of kv) { const i = p.indexOf("="); fd.append(`${process.env.PFX ?? "_1_"}${p.slice(0, i)}`, p.slice(i + 1)); }
fd.append("0", JSON.stringify(process.env.ARGS_JSON ? JSON.parse(process.env.ARGS_JSON) : ["$undefined", "$K1"]));
const headers = { "Next-Action": id, Origin: base, Accept: "text/x-component" };
if (cookieFile !== "-") headers.cookie = readFileSync(cookieFile, "utf8").trim();
if (process.env.EXTRA_COOKIE) headers.cookie = [headers.cookie, process.env.EXTRA_COOKIE].filter(Boolean).join("; ");
const t = performance.now();
const r = await fetch(base + path, { method: "POST", headers, body: fd, redirect: "manual" });
const body = await r.text();
console.log(r.status, Math.round(performance.now() - t) + "ms", body.split("\n").filter((l) => l.startsWith("1:") || l.includes("ok") || l.includes("error")).join(" | ").slice(0, 400) || body.slice(0, 300));

import { readFileSync, writeFileSync } from "node:fs";
const [file, cookieFile, path, base, out] = process.argv.slice(2);
const { headers, body } = JSON.parse(readFileSync(file, "utf8"));
const h = { cookie: readFileSync(cookieFile, "utf8").trim(), accept: "text/x-component", "content-type": "text/plain;charset=UTF-8" };
for (const [k, v] of Object.entries(headers)) if (/^next-/i.test(k)) h[k.toLowerCase()] = v;
const r = await fetch(base + path, { method: "POST", headers: h, body });
writeFileSync(out, Buffer.from(await r.arrayBuffer()));

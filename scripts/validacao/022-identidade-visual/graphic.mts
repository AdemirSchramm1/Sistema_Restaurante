import { readFileSync } from "node:fs"; import path from "node:path";
const ROOT = process.argv[2]!;
const { contrastRatio, luminanceOfOklch, parseOklch } = await import(path.join(ROOT, "src/lib/contrast.ts"));
const css = readFileSync(path.join(ROOT, "app/globals.css"), "utf8");
const tok = (b: string) => new Map([...b.matchAll(/--([\w-]+):\s*(oklch\([^)]*\))\s*;/g)].map((m) => [m[1]!, m[2]!]));
const root = (s: string) => /:root\s*\{([^}]*)\}/.exec(s)![1]!;
const T = { claro: tok(root(css)), escuro: tok(root(/@media \(prefers-color-scheme: dark\)\s*\{([\s\S]*?)\n\}/.exec(css)![1]!)) };
const L = (t: Map<string,string>, n: string) => luminanceOfOklch(parseOklch(t.get(n)!)!);
const pairs = process.argv.slice(3).map(p=>p.split(":"));
for (const [a,b,min] of pairs) { const r = Object.entries(T).map(([m,t])=>`${m} ${contrastRatio(L(t,a!),L(t,b!)).toFixed(2)}`).join("  "); console.log(`${a} sobre ${b}`.padEnd(40), r, min?`(mín ${min})`:""); }

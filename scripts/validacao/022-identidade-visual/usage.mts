import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
const ROOT = process.argv[2]!;
const { contrastRatio, luminanceOfOklch, parseOklch } = await import(path.join(ROOT, "src/lib/contrast.ts"));
const css = readFileSync(path.join(ROOT, "app/globals.css"), "utf8");
const tok = (b: string) => new Map([...b.matchAll(/--([\w-]+):\s*(oklch\([^)]*\))\s*;/g)].map((m) => [m[1]!, m[2]!]));
const root = (s: string) => /:root\s*\{([^}]*)\}/.exec(s)![1]!;
const light = tok(root(css));
const dark = tok(root(/@media \(prefers-color-scheme: dark\)\s*\{([\s\S]*?)\n\}/.exec(css)![1]!));
const L = (t: Map<string,string>, n: string) => { const p = parseOklch(t.get(n) ?? ""); return p ? luminanceOfOklch(p) : null; };
const R = (t: Map<string,string>, a: string, b: string) => { const x = L(t,a), y = L(t,b); return x==null||y==null? NaN : contrastRatio(x,y); };
const names = [...light.keys()].sort((a,b)=>b.length-a.length);
function files(d: string): string[] { return readdirSync(d,{withFileTypes:true}).flatMap(e=>{const p=path.join(d,e.name); return e.isDirectory()? (e.name==="node_modules"?[]:files(p)) : /\.tsx?$/.test(e.name)&&!/\.test\./.test(e.name)?[p]:[];}); }
const re = new RegExp(`(?<![\\w-])((?:[a-z-]+:)*)(text|bg|border(?:-[lrtbxy])?|ring|outline|fill|stroke|divide|decoration)-(${names.join("|")})(?:/(\\d+))?(?![\\w-])`,"g");
const mode = process.argv[3] ?? "summary";
const uses: Record<string, Set<string>> = {};
const strs: {file:string; line:number; s:string}[] = [];
for (const f of [...files(path.join(ROOT,"src")), ...files(path.join(ROOT,"app"))]) {
  const src = readFileSync(f,"utf8"); const rel = path.relative(ROOT,f);
  src.split("\n").forEach((line,i)=>{ for (const m of line.matchAll(re)) { const k=`${m[2]}-${m[3]}${m[4]?"/"+m[4]:""}`; (uses[k]??=new Set()).add(`${rel}:${i+1}`);} if (re.test(line)) strs.push({file:rel,line:i+1,s:line}); re.lastIndex=0; });
}
if (mode==="summary") { for (const k of Object.keys(uses).sort()) console.log(k.padEnd(34), uses[k]!.size); }
if (mode==="text") {
  // text-X on the base surfaces
  const surf = ["background","card","muted"];
  for (const k of Object.keys(uses).filter(k=>k.startsWith("text-")).sort()) {
    const t = k.slice(5).split("/")[0]!; if (k.includes("/")) { console.log(k, "OPACITY", [...uses[k]!].slice(0,3).join(" ")); continue; }
    const row = surf.map(s=>`${s}: ${R(light,t,s).toFixed(2)}/${R(dark,t,s).toFixed(2)}`).join("  ");
    console.log(k.padEnd(32), row);
  }
}
if (mode==="graphic") {
  for (const k of Object.keys(uses).filter(k=>/^(bg|border-[lrtbxy]|border|ring|outline|fill|stroke)-/.test(k)).sort()) {
    const t = k.replace(/^[a-z-]+?-(?=[a-z])/, ""); }
}
if (mode==="pairs") {
  // className lines with both bg-X and text-Y (same line)
  const seen = new Map<string,string[]>();
  for (const {file,line,s} of strs) {
    const bgs=[...s.matchAll(re)].filter(m=>m[2]==="bg"&&!m[1]).map(m=>m[3]!+(m[4]?"/"+m[4]:""));
    const txs=[...s.matchAll(re)].filter(m=>m[2]==="text"&&!m[1]).map(m=>m[3]!+(m[4]?"/"+m[4]:""));
    for (const b of bgs) for (const t of txs) { const key=`${t} on ${b}`; (seen.get(key)??seen.set(key,[]).get(key)!).push(`${file}:${line}`); }
  }
  for (const [k,v] of [...seen].sort()) { const [t,b]=k.split(" on "); const lr=R(light,t!.split("/")[0]!,b!.split("/")[0]!), dr=R(dark,t!.split("/")[0]!,b!.split("/")[0]!); const flag = (k.includes("/")?"OPAC ":"")+((lr<4.5||dr<4.5)?"<4.5":""); console.log(k.padEnd(48), lr.toFixed(2), dr.toFixed(2), flag, v.length, v[0]); }
}

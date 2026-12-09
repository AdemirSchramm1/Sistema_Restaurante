import { chromium } from "@playwright/test"; import { readFileSync } from "node:fs";
const B = "http://localhost:3000"; const k = JSON.parse(readFileSync("/tmp/val/b71.json", "utf8"));
const ck = readFileSync("/tmp/val/A-MANAGER.cookie", "utf8").trim(); const n = ck.split("=")[0];
const b = await chromium.launch(); const ctx = await b.newContext({ baseURL: B, locale: "pt-BR", permissions: ["clipboard-read", "clipboard-write"] });
await ctx.addCookies([{ name: n, value: ck.slice(n.length + 1), url: B }]); const p = await ctx.newPage();
const url = (t, sep = "/") => `https:${sep}${sep}ordermenu.com.br${sep}c${sep}${t}`;
const scan = async (text, delay = 8) => { await p.keyboard.type(text, { delay }); await p.keyboard.press("Enter"); };
const at = () => p.url().replace(B, "");
const r = (name, ok, extra = "") => console.log(`${ok ? "OK  " : "FALHA"} ${name} ${extra}`);
const valor = () => p.getByLabel("Valor (R$)");
// 1. leitor com o foco em lugar nenhum
await p.goto("/caixa"); await p.waitForLoadState("networkidle"); await p.locator("h1").click();
await scan(url(k.t45)); await p.waitForURL(/\/caixa\/./, { timeout: 5000 }).catch(() => {}); r("1 leitor (8 ms) com o foco no título abre a conta 045", at().includes(k.tab45), at());
// 2. na conta: Valor com "12", leitor de comanda de outro restaurante → aviso e Valor volta a "12"
await p.goto(`/caixa/${k.tab45}`); await p.waitForLoadState("networkidle");
await valor().click(); await p.keyboard.type("12", { delay: 150 }); await p.waitForTimeout(200);
await scan(url(k.other)); await p.waitForTimeout(1200);
r("2 leitor com o foco no Valor (\"12\"): só a leitura sai do campo", (await valor().inputValue()) === "12", `Valor="${await valor().inputValue()}" | aviso: ${(await p.getByRole("alert").allInnerTexts()).join(" / ").slice(0, 80)}`);
// 3. digitação humana rápida (60 ms) do endereço inteiro no Valor
await valor().fill(""); await valor().click(); await scan(url(k.t46), 60); await p.waitForTimeout(800);
r("3 pessoa digitando o endereço a 60 ms por tecla não vira leitura", at().includes(k.tab45), `ficou em ${at().slice(0, 20)}…; Valor="${(await valor().inputValue().catch(() => "?")).slice(0, 25)}…"`);
// 4. preenchimento automático (valor posto sem teclas) + Enter
await p.goto(`/caixa/${k.tab45}`); await p.waitForLoadState("networkidle");
await valor().fill(url(k.t46)); await valor().press("Enter"); await p.waitForTimeout(800);
r("4 preenchimento automático + Enter não vira leitura", at().includes(k.tab45), at().slice(0, 30));
// 5. colar (Ctrl+V) + Enter
await p.goto(`/caixa/${k.tab45}`); await p.waitForLoadState("networkidle");
await p.evaluate((t) => navigator.clipboard.writeText(t), url(k.t46)); await valor().click(); await p.keyboard.press("Control+V"); await p.keyboard.press("Enter"); await p.waitForTimeout(800);
r("5 colar + Enter não vira leitura", at().includes(k.tab45), `Valor="${(await valor().inputValue().catch(() => "?")).slice(0, 20)}…"`);
// 6. acentos digitados rápido (texto com ç, ã, é) a 8 ms no Valor: não é comanda, o texto fica
await p.goto(`/caixa/${k.tab45}`); await p.waitForLoadState("networkidle"); await valor().click();
await p.keyboard.type("pão de queijo com café e açúcar", { delay: 8 }); await p.waitForTimeout(100);
const v6 = await valor().inputValue(); r("6 rajada com acentos que não é comanda: nada some do campo", v6.length > 0, `Valor="${v6}" (o campo é numérico?)`);
// 7. ABNT2: a barra chega como ";" e os dois-pontos como "Ç"
await p.goto("/caixa"); await p.waitForLoadState("networkidle"); await p.locator("h1").click();
await scan(`httpsÇ;;ordermenu.com.br;c;${k.t46}`); await p.waitForURL(/\/caixa\/./, { timeout: 5000 }).catch(() => {});
r("7 leitor em inglês num teclado ABNT2 (\";\" no lugar de \"/\") abre a 046", at() !== "/caixa", at());
// 8. Caps Lock: letras com a caixa trocada
await p.goto("/caixa"); await p.waitForLoadState("networkidle"); await p.locator("h1").click();
const swapped = k.t45.replace(/[a-z]/gi, (c) => (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase()));
await scan(url(swapped)); await p.waitForTimeout(1500);
r("8 Caps Lock ligado (letras trocadas): a leitura é recusada com aviso", at() === "/caixa", `aviso: ${(await p.getByRole("alert").allInnerTexts()).join(" / ").slice(0, 80)}`);
// 9. leitor lento (40 ms) ainda lê; 70 ms não
await p.goto("/caixa"); await p.waitForLoadState("networkidle"); await p.locator("h1").click();
await scan(url(k.t45), 40); await p.waitForURL(/\/caixa\/./, { timeout: 5000 }).catch(() => {}); r("9 leitor a 40 ms por tecla ainda lê", at().includes(k.tab45), at());
await b.close();

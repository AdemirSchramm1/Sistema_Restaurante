// A1.1: sessão vencida, apagada (logout) e usuário desativado, em tela e em Server Action.
import { chromium } from "/home/user/Sistema_Restaurante/node_modules/@playwright/test/index.mjs";
import pg from "/home/user/Sistema_Restaurante/node_modules/pg/lib/index.js";
import { execSync } from "node:child_process";

const base = process.argv[2] ?? "http://localhost:3000";
const db = new pg.Client({ connectionString: "postgres://postgres:postgres@localhost:5432/restaurante" });
await db.connect();
const q = async (s, p = []) => (await db.query(s, p)).rows;

const newCookie = () =>
  execSync("node scripts/perf/seed-cookie.mjs CHEF", { cwd: "/home/user/Sistema_Restaurante" }).toString().trim();
const tokenOf = (c) => decodeURIComponent(c.split("=")[1]).split(".")[0];

const cases = {
  vencida: async (tok) => q("update sessions set expires_at = now() - interval '1 second' where token = $1", [tok]),
  apagada: async (tok) => q("delete from sessions where token = $1", [tok]),
  desativado: async (tok) =>
    q(
      "update memberships set active = false where user_id = (select user_id from sessions where token = $1)",
      [tok],
    ),
};

const browser = await chromium.launch();
for (const [name, invalidate] of Object.entries(cases)) {
  const cookie = newCookie();
  const tok = tokenOf(cookie);
  const cname = cookie.split("=")[0];
  const ctx = await browser.newContext({ baseURL: base });
  await ctx.addCookies([{ name: cname, value: cookie.slice(cname.length + 1), url: base }]);
  const page = await ctx.newPage();
  const r0 = await page.goto("/pedidos/cozinha");
  const form = page.locator('[aria-label^="Começar preparo do pedido"]').first();
  const label = await form.getAttribute("aria-label");
  const num = Number(label.match(/(\d+)$/)[1]);
  const before = (await q("select status, version from orders where number = $1 order by submitted_at desc limit 1", [num]))[0];

  await invalidate(tok);

  // Tela: GET sem seguir redirecionamento
  const screen = await fetch(`${base}/pedidos/cozinha`, { headers: { cookie }, redirect: "manual" });
  const stamp = await fetch(`${base}/api/tela/carimbo?tela=cozinha`, { headers: { cookie } });

  // Server Action: tocar em "Começar preparo" na tela que já estava aberta
  let actionBody = "";
  const resp = page.waitForResponse((r) => r.request().method() === "POST", { timeout: 15000 });
  await form.getByRole("button").first().click();
  const ar = await resp;
  try {
    actionBody = (await ar.text()).slice(0, 4000);
  } catch {}
  await page.waitForTimeout(800);
  const after = (await q("select status, version from orders where number = $1 order by submitted_at desc limit 1", [num]))[0];
  const alert = await page.locator('[role="alert"]').allInnerTexts();
  console.log(
    JSON.stringify({
      caso: name,
      telaAntes: r0.status(),
      telaDepois: `${screen.status} ${screen.headers.get("location") ?? ""}`,
      carimbo: stamp.status,
      acaoHttp: ar.status(),
      acaoUnauth: actionBody.includes("UNAUTHENTICATED"),
      pedido: { num, antes: before, depois: after },
      avisoNaTela: alert,
      urlDepois: page.url(),
    }),
  );
  await ctx.close();
  if (name === "desativado")
    await q("update memberships set active = true where user_id = (select user_id from sessions where token = $1)", [tok]);
}
await browser.close();
await db.end();

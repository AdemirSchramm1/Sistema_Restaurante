/**
 * Restaurante novo para o teste de carga (`scripts/perf/carga.mjs`), criado pelos casos de uso,
 * como o `tests/support/seed-menu.mts`. Não depende do restaurante de exemplo (spec 017), que fica
 * fora da `main`. Imprime, em JSON, o que o roteiro precisa: logins, mesas (QR code e tablet),
 * comandas e produtos.
 *
 *   tsx scripts/perf/carga-seed.mts <mesa|comanda> <mesas> <comandas>
 *
 * Equipe: gerente, dois cozinheiros, garçom, garçonete e caixa. Cardápio com seis pratos, cada um com
 * ficha técnica (o começo do preparo baixa o estoque). Toda mesa tem QR code e tablet. No modo
 * comanda, cria as comandas de 1 a <comandas> e troca o modo no fim; no modo mesa, as comandas não
 * são criadas.
 */
import "../load-env";
import { createDb } from "../../src/infra/db/db";
import { makeDeps } from "../../src/infra/deps";
import { MemoryMailer } from "../../src/infra/mailer/memory";
import { photoStorageFromEnv } from "../../src/infra/photos/from-env";
import { sharpProcessor } from "../../src/infra/photos/sharp-processor";
import { signUpRestaurant } from "../../src/application/access/sign-up-restaurant";
import { createItem } from "../../src/application/inventory/create-item";
import { createRecipe } from "../../src/application/inventory/recipes";
import { setRecipeSalePrice } from "../../src/application/inventory/product-costs";
import { createTablesInRange } from "../../src/application/ordering/tables";
import { createTabletLink } from "../../src/application/ordering/tablets";
import { createCards } from "../../src/application/ordering/tab-cards";
import { getTabMode, setTabMode } from "../../src/application/ordering/tab-mode";
import type { RequestContext } from "../../src/application/context";
import type { Role } from "../../src/domain/access/permissions";
import { d } from "../../src/domain/shared/decimal";
import { ok, type Result } from "../../src/domain/shared/result";

const mode = process.argv[2];
const TABLES = Number(process.argv[3] ?? 12);
const CARDS = Number(process.argv[4] ?? 0);
if (mode !== "mesa" && mode !== "comanda")
  throw new Error("Uso: carga-seed.mts <mesa|comanda> <mesas> <comandas>");
if (mode === "comanda" && CARDS < 1) throw new Error("O modo comanda precisa de comandas");

const PASSWORD = "carga-senha-123";
const env = (name: string) => {
  const v = process.env[name];
  if (!v) throw new Error(`Defina ${name}`);
  return v;
};
const db = createDb(env("DATABASE_URL"), 2);
const deps = makeDeps({
  db,
  mailer: new MemoryMailer(),
  appUrl: env("BETTER_AUTH_URL"),
  authSecret: env("BETTER_AUTH_SECRET"),
  photos: {
    processor: sharpProcessor,
    storage: photoStorageFromEnv(process.env, {
      put: () => Promise.reject(new Error("sem Blob na carga")),
      del: () => Promise.reject(new Error("sem Blob na carga")),
    }).storage,
  },
});
const unwrap = <T,>(r: Result<T>): T => {
  if (!r.ok) throw new Error(JSON.stringify(r.error));
  return r.value;
};
const stamp = Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
const domain = `${stamp}.carga.com.br`;
const email = (who: string) => `${who}@${domain}`;
const restaurantName = `Carga ${mode} ${stamp}`;

const signed = unwrap(
  await signUpRestaurant(
    deps,
    { restaurantName, userName: "Gerente Carga", email: email("gerente"), password: PASSWORD },
    { channel: "test" },
  ),
);
await deps.auth.markEmailVerified(signed.userId);
const m: RequestContext = { ...signed, roles: ["MANAGER"], origin: { channel: "test" } };
const audit = () => ({ at: deps.clock.now(), by: m.userId });

// O cadastro nasce em Comanda (spec 021, revisão de 2026-12-04). A carga começa em "Conta por mesa"
// e só troca para Comanda no fim, depois de criar as comandas, como o gerente faria.
unwrap(
  await deps.tenant(m.restaurantId, async (repos) => {
    const { version } = await repos.orderingSettings.lockTabMode();
    return repos.orderingSettings.setTabMode("TABLE", version, audit());
  }),
);

async function member(who: string, name: string, roles: Role[]) {
  const user = unwrap(await deps.auth.createUser({ email: email(who), password: PASSWORD, name }));
  await deps.auth.markEmailVerified(user.userId);
  unwrap(
    await deps.tenant(m.restaurantId, async (repos) => {
      await repos.members.create({ id: deps.ids.next(), userId: user.userId, roles }, audit());
      return ok(undefined);
    }),
  );
  return email(who);
}
const staff = {
  manager: email("gerente"),
  chef: await member("chef", "Chef Carga", ["CHEF"]),
  cook: await member("cozinha", "Cozinheiro Carga", ["CHEF"]),
  waiter: await member("garcom", "Garçom Carga", ["WAITER"]),
  launcher: await member("garconete", "Garçonete Carga", ["WAITER"]),
  cashier: await member("caixa", "Caixa Carga", ["CASHIER"]),
};

const subgroupId = unwrap(
  await deps.tenant(m.restaurantId, async (repos) =>
    ok((await repos.groups.tree(true))[0]!.subgroups[0]!.id),
  ),
);
const item = async (description: string, stockUnit: "un" | "kg") =>
  unwrap(
    await createItem(deps, m, {
      description,
      type: "INGREDIENT",
      subgroupId,
      stockUnit,
      purchaseUnitLabel: null,
      purchaseFactor: null,
    }),
  ).id;
const pao = await item("Pão de hambúrguer", "un");
const carne = await item("Carne moída", "kg");
const laranja = await item("Laranja", "kg");

const products: { id: string; name: string; price: string }[] = [];
const MENU: [string, string, "burger" | "suco"][] = [
  ["X-Burger", "28.00", "burger"],
  ["X-Salada", "26.00", "burger"],
  ["X-Bacon", "31.00", "burger"],
  ["X-Tudo", "35.90", "burger"],
  ["Suco de laranja", "9.00", "suco"],
  ["Suco duplo", "15.50", "suco"],
];
for (const [name, price, kind] of MENU) {
  const lines =
    kind === "burger"
      ? [
          { component: { kind: "ITEM" as const, id: pao }, quantity: d("1"), unit: "un" as const },
          { component: { kind: "ITEM" as const, id: carne }, quantity: d("150"), unit: "g" as const },
        ]
      : [{ component: { kind: "ITEM" as const, id: laranja }, quantity: d("400"), unit: "g" as const }];
  const id = unwrap(
    await createRecipe(deps, m, { name, kind: "DISH", yieldQuantity: null, yieldUnit: null, lines }),
  ).id;
  unwrap(await setRecipeSalePrice(deps, m, id, 1, d(price)));
  products.push({ id, name, price });
}

unwrap(await createTablesInRange(deps, m, { from: 1, to: TABLES }));
const rows = unwrap(await deps.tenant(m.restaurantId, async (repos) => ok(await repos.tables.list(false))));
const tables = [];
for (const row of rows) {
  unwrap(await createTabletLink(deps, m, { tableId: row.id, version: row.version }));
  const t = unwrap(await deps.tenant(m.restaurantId, async (repos) => ok((await repos.tables.get(row.id))!)));
  tables.push({ id: t.id, name: t.name, qrToken: t.qrToken, tabletToken: t.tabletToken });
}
tables.sort((a, b) => Number(a.name) - Number(b.name));

const cards: { number: number; code: string }[] = [];
if (mode === "comanda") {
  unwrap(await createCards(deps, m, { from: 1, to: CARDS }));
  const printed = unwrap(
    await deps.tenant(m.restaurantId, async (repos) => ok(await repos.tabCards.codes(1, CARDS))),
  );
  for (const c of printed) cards.push({ number: c.number, code: c.qrToken });
  const { version } = unwrap(await getTabMode(deps, m));
  unwrap(await setTabMode(deps, m, { mode: "CARD", version }));
}

console.log(
  JSON.stringify({
    mode,
    restaurantId: m.restaurantId,
    restaurantName,
    domain,
    password: PASSWORD,
    staff,
    tables,
    cards,
    products,
  }),
);
await db.$client.end();

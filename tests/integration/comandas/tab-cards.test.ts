import { describe, it, expect } from "vitest";
import { addMember, newRestaurant, testEnv } from "../harness";
import { code, unwrap } from "../ordering/fixtures";
import { cardAccess, cardOrder, cardScenario, db, inRepos } from "./fixtures";
import {
  cardQrCodes,
  createCards,
  listCards,
  rotateCardQr,
  setCardActive,
} from "../../../src/application/ordering/tab-cards";
import { listOpenTabs } from "../../../src/application/billing/tabs";
import { d } from "../../../src/domain/shared/decimal";

/** Spec 021, US2 (T024): o gerente cria, imprime, troca o QR code e inativa as comandas. */

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

const auditOf = async (restaurantId: string) =>
  (
    await db().query(
      `select entity_id, action, changes, user_id from audit_log
        where entity = 'tab_card' and restaurant_id = $1 and action <> 'DENIED' order by occurred_at, id`,
      [restaurantId],
    )
  ).rows;

describe("cadastro das comandas (spec 021, US2)", () => {
  it("cria uma faixa, diz quais já existiam e grava uma linha de auditoria por lote", async () => {
    const env = testEnv();
    const m = await newRestaurant(env, "TABLE");
    expect(unwrap(await createCards(env.deps, m, { from: 1, to: 50 }))).toEqual({
      created: range(1, 50),
      existing: [],
    });
    expect(unwrap(await createCards(env.deps, m, { from: 45, to: 60 }))).toEqual({
      created: range(51, 60),
      existing: range(45, 50),
    });
    expect(unwrap(await createCards(env.deps, m, { from: 50, to: 52 }))).toEqual({
      created: [],
      existing: [50, 51, 52],
    });
    expect(unwrap(await createCards(env.deps, m, { from: 9500, to: 9999 })).created).toHaveLength(500);
    for (const [from, to] of [
      [0, 3],
      [10, 5],
      [9999, 10000],
      [1, 501],
      [1.5, 3],
    ] as const)
      expect(code(await createCards(env.deps, m, { from, to }))).toBe("INVALID_CARD_RANGE");

    // Uma linha por lote com as comandas criadas; o lote que não criou nada não grava.
    expect(await auditOf(m.restaurantId)).toEqual([
      { entity_id: null, action: "CREATE", changes: { cards: "1 a 50" }, user_id: m.userId },
      { entity_id: null, action: "CREATE", changes: { cards: "51 a 60" }, user_id: m.userId },
      { entity_id: null, action: "CREATE", changes: { cards: "9500 a 9999" }, user_id: m.userId },
    ]);
    const codes = await db().query<{ qr_token: string }>(
      "select qr_token from tab_cards where restaurant_id = $1",
      [m.restaurantId],
    );
    expect(new Set(codes.rows.map((r) => r.qr_token)).size).toBe(560);
  });

  it("lista Livre e Em uso com o total, filtra pela situação e busca pelo número", async () => {
    const env = testEnv();
    const { m, s } = await cardScenario(env);
    unwrap(await createCards(env.deps, m, { from: 44, to: 46 }));
    const id = async (n: number) =>
      (
        await db().query("select id from tab_cards where restaurant_id = $1 and number = $2", [
          m.restaurantId,
          n,
        ])
      ).rows[0].id as string;
    const tab = await inRepos(env, m, async (repos) =>
      repos.tabs.openForCardOrder(await id(45), env.clock.now(), d("10")),
    );
    await cardOrder(env, m, s, {
      tabId: tab.id,
      tableId: s.table.tableId,
      cardId: await id(45),
      total: "59.00",
    });
    const v46 = (await db().query("select version from tab_cards where id = $1", [await id(46)])).rows[0]
      .version as number;
    unwrap(await setCardActive(env.deps, m, { id: await id(46), active: false, version: v46 }));

    const all = unwrap(await listCards(env.deps, m, {}));
    expect(all.counts).toEqual({ total: 3, free: 1, inUse: 1, inactive: 1 });
    expect(all.cards.map((c) => [c.label, c.active, c.tab?.total.toFixed(2) ?? null])).toEqual([
      ["Comanda 044", true, null],
      ["Comanda 045", true, "59.00"],
      ["Comanda 046", false, null],
    ]);
    expect(all.cards[1]).toEqual({
      id: await id(45),
      number: 45,
      label: "Comanda 045",
      active: true,
      version: 1,
      tab: { id: tab.id, total: d("59.00") },
    });

    const numbers = async (input: Parameters<typeof listCards>[2]) =>
      unwrap(await listCards(env.deps, m, input)).cards.map((c) => c.number);
    expect(await numbers({ status: "FREE" })).toEqual([44]);
    expect(await numbers({ status: "IN_USE" })).toEqual([45]);
    expect(await numbers({ status: "INACTIVE" })).toEqual([46]);
    expect(await numbers({ search: "45" })).toEqual([45]);
    expect(await numbers({ search: " 045 " })).toEqual([45]);
    expect(await numbers({ search: "45", status: "FREE" })).toEqual([]);
    expect(await numbers({ search: "4" })).toEqual([]);
    expect(await numbers({ search: "abc" })).toEqual([]);
    expect(await numbers({ search: "" })).toEqual([44, 45, 46]);
    // O filtro não muda a contagem: a tela mostra quantas há em cada situação.
    expect(unwrap(await listCards(env.deps, m, { status: "FREE" })).counts.total).toBe(3);
  });

  it("trocar o QR code: o código antigo para na hora e os acessos abertos pelo cartão antigo acabam", async () => {
    const env = testEnv();
    const m = await newRestaurant(env, "TABLE", "Cantina da Nona");
    unwrap(await createCards(env.deps, m, { from: 45, to: 46 }));
    const before = unwrap(await cardQrCodes(env.deps, m, {}));
    expect(before.restaurantName).toBe("Cantina da Nona");
    expect(before.cards.map((c) => c.label)).toEqual(["Comanda 045", "Comanda 046"]);
    const [c45, c46] = before.cards;
    expect(c45!.url).toMatch(/^http:\/\/localhost:3000\/c\/[A-Za-z0-9_-]{43}$/);
    expect(c45!.svg.startsWith("<svg")).toBe(true);
    const oldCode = c45!.url.split("/c/")[1]!;
    await expect(env.deps.global.tabCardByQrToken(oldCode)).resolves.toEqual({
      restaurantId: m.restaurantId,
      cardId: c45!.id,
      active: true,
    });
    const access45 = await cardAccess(env, m, c45!.id);
    const access46 = await cardAccess(env, m, c46!.id);

    env.clock.advance(60_000);
    unwrap(await rotateCardQr(env.deps, m, { id: c45!.id, version: 1 }));
    await expect(env.deps.global.tabCardByQrToken(oldCode)).resolves.toBeNull();
    const after = unwrap(await cardQrCodes(env.deps, m, { from: 45, to: 45 }));
    expect(after.cards.map((c) => c.number)).toEqual([45]);
    expect(after.cards[0]!.url).not.toBe(c45!.url);
    await expect(
      env.deps.global.tabCardByQrToken(after.cards[0]!.url.split("/c/")[1]!),
    ).resolves.toMatchObject({
      cardId: c45!.id,
    });
    const accesses = await db().query(
      "select id, ended_at, end_reason from menu_accesses where id = any($1) order by id",
      [[access45, access46]],
    );
    expect(accesses.rows).toEqual(
      [
        { id: access45, ended_at: env.clock.now(), end_reason: "CARD_ROTATED" },
        { id: access46, ended_at: null, end_reason: null },
      ].sort((a, b) => a.id.localeCompare(b.id)),
    );

    expect(code(await rotateCardQr(env.deps, m, { id: c45!.id, version: 1 }))).toBe("STALE_RECORD");
    expect(code(await rotateCardQr(env.deps, m, { id: crypto.randomUUID(), version: 1 }))).toBe("NOT_FOUND");
    // Formulário adulterado: id que nem é um id.
    expect(code(await rotateCardQr(env.deps, m, { id: "nao-e-id", version: 1 }))).toBe("NOT_FOUND");
    // Só a hora da troca, com o número da comanda para a Auditoria dizer qual foi.
    expect((await auditOf(m.restaurantId)).slice(1)).toEqual([
      {
        entity_id: c45!.id,
        action: "UPDATE",
        changes: { card: 45, qrRotatedAt: [null, env.clock.now().toISOString()] },
        user_id: m.userId,
      },
    ]);
  });

  it("inativar e reativar com confirmação de versão; a conta aberta da comanda inativa continua no Caixa", async () => {
    const env = testEnv();
    const { m, s } = await cardScenario(env);
    const cashier = await addMember(env, m, ["CASHIER"]);
    unwrap(await createCards(env.deps, m, { from: 45, to: 45 }));
    const [card] = unwrap(await listCards(env.deps, m, {})).cards;
    const tab = await inRepos(env, m, (repos) =>
      repos.tabs.openForCardOrder(card!.id, env.clock.now(), null),
    );
    await cardOrder(env, m, s, { tabId: tab.id, tableId: s.table.tableId, cardId: card!.id, total: "64.90" });

    unwrap(await setCardActive(env.deps, m, { id: card!.id, active: false, version: 1 }));
    expect(code(await setCardActive(env.deps, m, { id: card!.id, active: true, version: 1 }))).toBe(
      "STALE_RECORD",
    );
    expect(code(await setCardActive(env.deps, m, { id: card!.id, active: false, version: 2 }))).toBe(
      "NO_CHANGE",
    );
    expect(
      code(await setCardActive(env.deps, m, { id: crypto.randomUUID(), active: false, version: 1 })),
    ).toBe("NOT_FOUND");
    expect(code(await setCardActive(env.deps, m, { id: "nao-e-id", active: false, version: 1 }))).toBe(
      "NOT_FOUND",
    );
    const open = unwrap(await listOpenTabs(env.deps, cashier));
    expect(open.tabs.map((t) => [t.id, t.cardNumber, t.total.toFixed(2)])).toEqual([[tab.id, 45, "64.90"]]);
    const [inactive] = unwrap(await listCards(env.deps, m, {})).cards;
    expect(inactive).toMatchObject({ active: false, version: 2, tab: { id: tab.id } });

    unwrap(await setCardActive(env.deps, m, { id: card!.id, active: true, version: 2 }));
    expect((await auditOf(m.restaurantId)).slice(1)).toEqual([
      {
        entity_id: card!.id,
        action: "DEACTIVATE",
        changes: { card: 45, active: [true, false] },
        user_id: m.userId,
      },
      {
        entity_id: card!.id,
        action: "REACTIVATE",
        changes: { card: 45, active: [false, true] },
        user_id: m.userId,
      },
    ]);
  });

  it("a folha: sem faixa, todas as ativas; com faixa, as ativas dela; até 500 cartões de uma vez", async () => {
    const env = testEnv();
    const m = await newRestaurant(env, "TABLE");
    unwrap(await createCards(env.deps, m, { from: 1, to: 500 }));
    unwrap(await createCards(env.deps, m, { from: 1000, to: 1000 }));
    const one = await db().query("select id from tab_cards where restaurant_id = $1 and number = 2", [
      m.restaurantId,
    ]);
    unwrap(await setCardActive(env.deps, m, { id: one.rows[0].id, active: false, version: 1 }));

    const numbers = async (input: Parameters<typeof cardQrCodes>[2]) =>
      unwrap(await cardQrCodes(env.deps, m, input)).cards.map((c) => c.number);
    expect(await numbers({ from: 1, to: 3 })).toEqual([1, 3]);
    expect(await numbers({ from: 999, to: 9999 })).toEqual([1000]);
    // 500 ativas: 1 a 500 menos a 2, mais a 1000.
    expect(await numbers({})).toHaveLength(500);
    unwrap(await createCards(env.deps, m, { from: 1001, to: 1001 }));
    expect(code(await cardQrCodes(env.deps, m, {}))).toBe("INVALID_CARD_RANGE");
    expect(code(await cardQrCodes(env.deps, m, { from: 5, to: 4 }))).toBe("INVALID_CARD_RANGE");
    expect(code(await cardQrCodes(env.deps, m, { from: 0, to: 4 }))).toBe("INVALID_CARD_RANGE");
    expect(await numbers({ from: 1001, to: 1001 })).toEqual([1001]);
  });

  it("só o gerente cuida das comandas; as tentativas negadas vão para a auditoria", async () => {
    const env = testEnv();
    const m = await newRestaurant(env, "TABLE");
    const waiter = await addMember(env, m, ["WAITER"]);
    const cashier = await addMember(env, m, ["CASHIER"]);
    const chef = await addMember(env, m, ["CHEF"]);
    unwrap(await createCards(env.deps, m, { from: 1, to: 1 }));
    const [card] = unwrap(await listCards(env.deps, m, {})).cards;
    expect(code(await listCards(env.deps, waiter, {}))).toBe("FORBIDDEN");
    expect(code(await createCards(env.deps, cashier, { from: 2, to: 3 }))).toBe("FORBIDDEN");
    expect(code(await rotateCardQr(env.deps, waiter, { id: card!.id, version: 1 }))).toBe("FORBIDDEN");
    expect(code(await setCardActive(env.deps, cashier, { id: card!.id, active: false, version: 1 }))).toBe(
      "FORBIDDEN",
    );
    expect(code(await cardQrCodes(env.deps, chef, {}))).toBe("FORBIDDEN");
    const denied = await db().query(
      "select user_id from audit_log where entity = 'tab_card' and action = 'DENIED' and restaurant_id = $1",
      [m.restaurantId],
    );
    expect(denied.rows.map((r) => r.user_id).sort()).toEqual(
      [waiter.userId, cashier.userId, waiter.userId, cashier.userId, chef.userId].sort(),
    );
  });

  it("a comanda de outro restaurante não aparece, não troca e não inativa", async () => {
    const env = testEnv();
    const a = await newRestaurant(env, "TABLE");
    const b = await newRestaurant(env, "TABLE");
    unwrap(await createCards(env.deps, a, { from: 45, to: 45 }));
    unwrap(await createCards(env.deps, b, { from: 45, to: 46 }));
    const [theirs] = unwrap(await listCards(env.deps, b, {})).cards;
    expect(unwrap(await listCards(env.deps, a, {})).cards.map((c) => c.id)).not.toContain(theirs!.id);
    expect(code(await rotateCardQr(env.deps, a, { id: theirs!.id, version: 1 }))).toBe("NOT_FOUND");
    expect(code(await setCardActive(env.deps, a, { id: theirs!.id, active: false, version: 1 }))).toBe(
      "NOT_FOUND",
    );
    expect(unwrap(await cardQrCodes(env.deps, a, {})).cards).toHaveLength(1);
    expect(unwrap(await listCards(env.deps, b, {})).cards[0]).toMatchObject({ active: true, version: 1 });
  });

  it("nenhum código de QR code vai para a auditoria", async () => {
    const env = testEnv();
    const m = await newRestaurant(env, "TABLE");
    unwrap(await createCards(env.deps, m, { from: 1, to: 20 }));
    const [first] = unwrap(await listCards(env.deps, m, {})).cards;
    const old = await db().query<{ qr_token: string }>(
      "select qr_token from tab_cards where restaurant_id = $1",
      [m.restaurantId],
    );
    unwrap(await rotateCardQr(env.deps, m, { id: first!.id, version: 1 }));
    unwrap(await setCardActive(env.deps, m, { id: first!.id, active: false, version: 2 }));
    const now = await db().query<{ qr_token: string }>(
      "select qr_token from tab_cards where restaurant_id = $1",
      [m.restaurantId],
    );
    const trail = JSON.stringify(
      (await db().query("select * from audit_log where restaurant_id = $1", [m.restaurantId])).rows,
    );
    for (const { qr_token } of [...old.rows, ...now.rows]) expect(trail).not.toContain(qr_token);
  });
});

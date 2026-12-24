import { afterEach, describe, expect, it } from "vitest";
import { newRestaurant, ownerTestDb, testEnv, type TestEnv } from "../harness";
import { otherInstance } from "../instances";
import { code, orderingScenario, tableWithQr, unwrap } from "./fixtures";
import { inRepos } from "../comandas/fixtures";
import { countingEnv } from "../performance/counting";
import { bindTablet, openCardAccess, openMenuAccess } from "../../../src/application/ordering/menu-access";
import { createCards, rotateCardQr, listCards } from "../../../src/application/ordering/tab-cards";
import { createTabletLink } from "../../../src/application/ordering/tablets";
import { submitOrder } from "../../../src/application/ordering/submit-order";
import { cardScanResponse, qrScanResponse } from "../../../src/actions/_qr-scan";
import { tabletBindResponse } from "../../../src/actions/_tablet";
import { SCAN_LIMITS } from "../../../src/domain/ordering/scan-limits";
import type { RequestContext } from "../../../src/application/context";

/**
 * Spec 028: limite das leituras de QR code (comanda, mesa, tablet) por código e por IP, com a contagem
 * no PostgreSQL, valendo entre instâncias; e os 10 pedidos por acesso com envios em paralelo.
 */

const MIN = 60_000;
let ipSeq = 0;
/** Um celular diferente a cada chamada (o limite por IP não entra no caminho). */
const newIp = () => `198.51.${Math.floor(++ipSeq / 250)}.${(ipSeq % 250) + 1}`;
const origin = (ip: string | null = newIp()) => ({ ip, userAgent: "Celular" });

const closers: (() => Promise<void>)[] = [];
afterEach(async () => {
  while (closers.length) await closers.pop()!();
});
const second = (env: TestEnv) => {
  const o = otherInstance(env);
  closers.push(o.close);
  return o.deps;
};

async function cardRestaurant(env: TestEnv) {
  const m = await newRestaurant(env, "CARD");
  unwrap(await createCards(env.deps, m, { from: 1, to: 2 }));
  const qr = async (n: number) => (await inRepos(env, m, (repos) => repos.tabCards.codes(n, n)))[0]!.qrToken;
  return { m, qr };
}

const openAccesses = async (restaurantId: string) =>
  (
    await ownerTestDb().$client.query<{ n: number }>(
      "select count(*)::int as n from menu_accesses where restaurant_id = $1 and ended_at is null",
      [restaurantId],
    )
  ).rows[0]!.n;

const readCard = (
  deps: TestEnv["deps"],
  c: string,
  ip: string | null = newIp(),
  previousCookie: string | null = null,
) => openCardAccess(deps, { code: c, previousCookie, origin: origin(ip) });

describe("limite de leituras do QR code da comanda (spec 028, US1)", () => {
  it("os números do salão: 10 por comanda e 40 por mesa por hora, 10 por link de tablet, 240 por IP por minuto", () => {
    expect(SCAN_LIMITS).toEqual({
      cardScan: { windowSeconds: 3600, max: 10 },
      tableScan: { windowSeconds: 3600, max: 40 },
      tabletLink: { windowSeconds: 3600, max: 10 },
      scanByIp: { windowSeconds: 60, max: 240 },
    });
  });

  it("duas instâncias lendo a mesma comanda em paralelo abrem no máximo 10 acessos; a 11ª ouve quanto esperar", async () => {
    const env = testEnv();
    const b = second(env);
    const { m, qr } = await cardRestaurant(env);
    const c = await qr(1);
    const results = await Promise.all(
      Array.from({ length: 16 }, (_, i) => readCard(i % 2 ? b : env.deps, c)),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(10);
    const refused = results.filter((r) => !r.ok);
    expect(refused).toHaveLength(6);
    for (const r of refused) {
      expect(code(r)).toBe("SCAN_LIMIT");
      expect(r.ok ? 0 : r.error.details?.retryAfterSeconds).toBe(3600);
    }
    expect(await openAccesses(m.restaurantId)).toBe(10);
  });

  it("a hora acaba e a comanda volta a abrir; a outra comanda tem a sua contagem", async () => {
    const env = testEnv();
    const { qr } = await cardRestaurant(env);
    const c1 = await qr(1);
    for (let i = 0; i < 10; i++) expect(code(await readCard(env.deps, c1))).toBe("OK");
    env.clock.advance(59 * MIN);
    const late = await readCard(env.deps, c1);
    expect(code(late)).toBe("SCAN_LIMIT");
    expect(late.ok ? 0 : late.error.details?.retryAfterSeconds).toBe(60);
    expect(code(await readCard(env.deps, await qr(2)))).toBe("OK");
    env.clock.advance(MIN);
    expect(code(await readCard(env.deps, c1))).toBe("OK");
  });

  it("Trocar QR code começa uma contagem nova (o remédio da comanda fotografada)", async () => {
    const env = testEnv();
    const { m, qr } = await cardRestaurant(env);
    const old = await qr(1);
    for (let i = 0; i < 10; i++) unwrap(await readCard(env.deps, old));
    expect(code(await readCard(env.deps, old))).toBe("SCAN_LIMIT");
    const card = unwrap(await listCards(env.deps, m, { search: "1" })).cards.find((x) => x.number === 1)!;
    unwrap(await rotateCardQr(env.deps, m, { id: card.id, version: card.version }));
    expect(code(await readCard(env.deps, await qr(1)))).toBe("OK");
  });

  it("leitura recusada não abre acesso nem encerra o acesso anterior do celular", async () => {
    const env = testEnv();
    const { m, qr } = await cardRestaurant(env);
    const c1 = await qr(1);
    const mine = unwrap(await readCard(env.deps, await qr(2))).cookie;
    for (let i = 0; i < 10; i++) unwrap(await readCard(env.deps, c1));
    expect(await openAccesses(m.restaurantId)).toBe(11);
    // O celular com o acesso da Comanda 002 lê a 001, que estourou: nada muda.
    expect(code(await readCard(env.deps, c1, newIp(), mine))).toBe("SCAN_LIMIT");
    expect(await openAccesses(m.restaurantId)).toBe(11);
  });

  it("o celular que ainda tem um acesso aberto desta comanda entra com ele, mesmo com o limite estourado (US2-1)", async () => {
    const env = testEnv();
    const { qr } = await cardRestaurant(env);
    const c1 = await qr(1);
    const mine = unwrap(await readCard(env.deps, c1)).cookie;
    for (let i = 0; i < 9; i++) unwrap(await readCard(env.deps, c1));
    env.clock.advance(5 * MIN);
    const again = unwrap(await readCard(env.deps, c1, newIp(), mine));
    expect(again.cookie).toBe(mine);
    // Vencido o acesso (20 minutos), não há o que manter.
    env.clock.advance(16 * MIN);
    expect(code(await readCard(env.deps, c1, newIp(), mine))).toBe("SCAN_LIMIT");
  });

  it("a chave guarda o SHA-256 do código, nunca o código", async () => {
    const env = testEnv();
    const { qr } = await cardRestaurant(env);
    const c1 = await qr(1);
    unwrap(await readCard(env.deps, c1, "203.0.113.50"));
    const keys = (await ownerTestDb().$client.query<{ key: string }>("select key from rate_limits")).rows.map(
      (r) => r.key,
    );
    expect(keys.sort()).toEqual([`cardScan:${env.deps.tokens.hash(c1)}`, "scanByIp:203.0.113.50"]);
  });
});

describe("limite por IP (spec 028, US1-2; FR-003)", () => {
  it("240 leituras por minuto por IP, somando mesa e comanda, entre instâncias; outro IP segue livre", async () => {
    const env = testEnv();
    const b = second(env);
    const mesa = await newRestaurant(env, "TABLE");
    const tables: { tableId: string; token: string }[] = [];
    for (let i = 1; i <= 6; i++) tables.push(await tableWithQr(env, mesa, String(i)));
    const { qr } = await cardRestaurant(env);
    const cards = [await qr(1), await qr(2)];
    const ip = "203.0.113.9";
    const table = (deps: TestEnv["deps"], i: number) =>
      openMenuAccess(deps, { qrToken: tables[i % 6]!.token, previousCookie: null, origin: origin(ip) });
    // 220 leituras em 6 mesas (37 ou 36 cada, abaixo das 40) e 20 em 2 comandas (10 cada): 240,
    // metade em cada instância, em paralelo.
    const reads = [
      ...Array.from({ length: 220 }, (_, i) => table(i % 2 ? b : env.deps, i)),
      ...Array.from({ length: 20 }, (_, i) => readCard(i % 2 ? b : env.deps, cards[i % 2]!, ip)),
    ];
    expect((await Promise.all(reads)).map(code)).toEqual(Array(240).fill("OK"));
    // A Mesa 5 ainda cabe no limite dela (36 de 40): quem barra é o IP.
    const over = await table(b, 4);
    expect(code(over)).toBe("SCAN_LIMIT");
    expect(over.ok ? 0 : over.error.details?.retryAfterSeconds).toBe(60);
    expect(
      code(
        await openMenuAccess(env.deps, {
          qrToken: tables[5]!.token,
          previousCookie: null,
          origin: origin("203.0.113.10"),
        }),
      ),
    ).toBe("OK");
    env.clock.advance(MIN);
    expect(code(await table(env.deps, 4))).toBe("OK");
  });

  it("sem IP vale só o limite do código: o salão sem X-Forwarded-For não divide um balde único", async () => {
    const env = testEnv();
    const mesa = await newRestaurant(env, "TABLE");
    const tables: { tableId: string; token: string }[] = [];
    for (let i = 1; i <= 2; i++) tables.push(await tableWithQr(env, mesa, String(i)));
    for (let i = 0; i < 80; i++)
      expect(
        code(
          await openMenuAccess(env.deps, {
            qrToken: tables[i % 2]!.token,
            previousCookie: null,
            origin: origin(null),
          }),
        ),
      ).toBe("OK");
    const keys = (await ownerTestDb().$client.query<{ key: string }>("select key from rate_limits")).rows;
    expect(keys.every((k) => k.key.startsWith("tableScan:"))).toBe(true);
  });
});

describe("limite do QR code da mesa e do link do tablet (spec 028, US1-1)", () => {
  it("40 leituras por hora por mesa; o celular com o acesso aberto da mesa entra com ele", async () => {
    const env = testEnv();
    const m = await newRestaurant(env, "TABLE");
    const t = await tableWithQr(env, m, "12");
    const read = (cookie: string | null = null) =>
      openMenuAccess(env.deps, { qrToken: t.token, previousCookie: cookie, origin: origin() });
    const first = unwrap(await read()).cookie;
    for (let i = 0; i < 39; i++) unwrap(await read());
    expect(code(await read())).toBe("SCAN_LIMIT");
    expect(unwrap(await read(first)).cookie).toBe(first);
  });

  it("10 ligações por hora por link; o tablet já ligado a esta mesa continua ligado", async () => {
    const env = testEnv();
    const m = await newRestaurant(env, "TABLE");
    const t = await tableWithQr(env, m, "12");
    const token = await tabletToken(env, m, t.tableId);
    const bind = (cookie: string | null = null) =>
      bindTablet(env.deps, { tabletToken: token, cookie, origin: origin() });
    const bound = await bind();
    expect(bound.kind).toBe("BOUND");
    const cookie = bound.kind === "BOUND" ? bound.cookie : "";
    for (let i = 0; i < 9; i++) expect((await bind()).kind).toBe("IN_USE");
    expect(await bind()).toEqual({ kind: "LIMITED", retryAfterSeconds: 3600 });
    expect(await bind(cookie)).toEqual({ kind: "BOUND", cookie });
  });
});

describe("acima do limite, só o acesso aberto do mesmo dono passa (spec 028, US2-1)", () => {
  /** O IP já gastou o minuto: a próxima leitura dele é recusada, seja qual for o código. */
  const exhaust = async (env: TestEnv, ip: string) =>
    ownerTestDb().$client.query(
      "insert into rate_limits (key, window_started_at, count) values ($1, $2, $3)",
      [`scanByIp:${ip}`, env.clock.now(), SCAN_LIMITS.scanByIp.max],
    );

  it("código inventado, cookie desconhecido, cookie do tablet ou de outro restaurante: SCAN_LIMIT", async () => {
    const env = testEnv();
    const { qr } = await cardRestaurant(env);
    const other = await cardRestaurant(env);
    const otherCookie = unwrap(await readCard(env.deps, await other.qr(1))).cookie;
    const m = await newRestaurant(env, "TABLE");
    const t = await tableWithQr(env, m, "1");
    const token = await tabletToken(env, m, t.tableId);
    const bound = await bindTablet(env.deps, { tabletToken: token, cookie: null, origin: origin() });
    const tabletCookie = bound.kind === "BOUND" ? bound.cookie : "";
    const ip = "203.0.113.66";
    await exhaust(env, ip);
    const c1 = await qr(1);
    for (const cookie of [null, "cookie-que-nao-existe", tabletCookie, otherCookie])
      expect(code(await readCard(env.deps, c1, ip, cookie))).toBe("SCAN_LIMIT");
    expect(code(await readCard(env.deps, "B".repeat(43), ip))).toBe("SCAN_LIMIT");
    expect(
      code(
        await openMenuAccess(env.deps, {
          qrToken: "C".repeat(43),
          previousCookie: tabletCookie,
          origin: origin(ip),
        }),
      ),
    ).toBe("SCAN_LIMIT");
    expect(
      code(
        await openMenuAccess(env.deps, { qrToken: t.token, previousCookie: otherCookie, origin: origin(ip) }),
      ),
    ).toBe("SCAN_LIMIT");
  });

  it("link de tablet inventado com o IP estourado: LIMITED, não 'link inválido'", async () => {
    const env = testEnv();
    const ip = "203.0.113.67";
    await exhaust(env, ip);
    expect(
      await bindTablet(env.deps, { tabletToken: "D".repeat(43), cookie: null, origin: origin(ip) }),
    ).toEqual({
      kind: "LIMITED",
      retryAfterSeconds: 60,
    });
    expect(
      (await bindTablet(env.deps, { tabletToken: "D".repeat(43), cookie: null, origin: origin() })).kind,
    ).toBe("INVALID");
  });
});

describe("respostas da rota com o limite estourado (spec 028, US2-2)", () => {
  it("comanda e mesa: 429, Retry-After e a mensagem em português; tablet: a sua mensagem", async () => {
    const env = testEnv();
    const { qr } = await cardRestaurant(env);
    const c1 = await qr(1);
    for (let i = 0; i < 10; i++) unwrap(await readCard(env.deps, c1));
    const phone = { cookie: null, ip: newIp(), userAgent: "Celular", secure: true };
    const res = await cardScanResponse(env.deps, { ...phone, code: c1 });
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("3600");
    expect(await res.text()).toContain(
      "Muitas leituras deste QR code agora. Escaneie de novo em 60 minutos ou chame um garçom.",
    );

    const m = await newRestaurant(env, "TABLE");
    const t = await tableWithQr(env, m, "1");
    for (let i = 0; i < 40; i++)
      unwrap(await openMenuAccess(env.deps, { qrToken: t.token, previousCookie: null, origin: origin() }));
    env.clock.advance(59 * MIN + 30_000);
    const mesa = await qrScanResponse(env.deps, { ...phone, token: t.token });
    expect(mesa.status).toBe(429);
    expect(mesa.headers.get("retry-after")).toBe("30");
    expect(await mesa.text()).toContain("Escaneie de novo em 1 minuto ou chame um garçom.");

    const token = await tabletToken(env, m, t.tableId);
    for (let i = 0; i < 10; i++)
      await bindTablet(env.deps, { tabletToken: token, cookie: null, origin: origin() });
    const tab = await tabletBindResponse(env.deps, { ...phone, token });
    expect(tab.status).toBe(429);
    expect(await tab.text()).toContain(
      "Muitas tentativas de ligar este tablet. Tente de novo em 60 minutos ou peça ao gerente um link novo.",
    );
  });

  it("dentro do limite, a leitura continua indo para o cardápio com o cookie", async () => {
    const env = testEnv();
    const { qr } = await cardRestaurant(env);
    const res = await cardScanResponse(env.deps, {
      code: await qr(1),
      cookie: null,
      ip: newIp(),
      userAgent: "Celular",
      secure: true,
    });
    expect(res.status).toBe(303);
    expect(res.headers.get("set-cookie")).toMatch(/^menu_access=/);
  });
});

describe("custo do limite (spec 028, SC-001)", () => {
  // Antes da 028: comanda 7 idas, mesa 7, tablet 5 (sem cookie anterior). O limite acrescenta 1.
  it("cada leitura faz uma ida a mais ao banco, só uma, e o envio do pedido nenhuma", async () => {
    const env = testEnv();
    const counting = countingEnv(env);
    closers.push(counting.close);
    const { qr } = await cardRestaurant(env);
    const c1 = await qr(1);
    const m = await newRestaurant(env, "TABLE");
    const s = await orderingScenario(env, m);
    const tok = await tabletToken(env, m, s.table.tableId);

    counting.take();
    unwrap(await openCardAccess(counting.deps, { code: c1, previousCookie: null, origin: origin() }));
    expect(counting.take()).toBe(7 + 1);
    unwrap(
      await openMenuAccess(counting.deps, { qrToken: s.table.token, previousCookie: null, origin: origin() }),
    );
    expect(counting.take()).toBe(7 + 1);
    expect((await bindTablet(counting.deps, { tabletToken: tok, cookie: null, origin: origin() })).kind).toBe(
      "BOUND",
    );
    expect(counting.take()).toBe(5 + 1);
    unwrap(
      await submitOrder(counting.deps, s.cookie, {
        clientRequestId: crypto.randomUUID(),
        lines: [s.juice()],
      }),
    );
    expect(counting.take()).toBe(SUBMIT_ROUND_TRIPS);
  });
});

describe("10 pedidos por acesso com várias instâncias (spec 028, US3)", () => {
  it("20 envios em paralelo do mesmo acesso, por duas instâncias, gravam 10 pedidos; o mesmo envio repetido não conta", async () => {
    const env = testEnv();
    const b = second(env);
    const m = await newRestaurant(env, "TABLE");
    const s = await orderingScenario(env, m);
    const repeated = crypto.randomUUID();
    const first = unwrap(
      await submitOrder(env.deps, s.cookie, { clientRequestId: repeated, lines: [s.juice()] }),
    );
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        submitOrder(i % 2 ? b : env.deps, s.cookie, {
          clientRequestId: i < 2 ? repeated : crypto.randomUUID(),
          lines: [s.juice()],
        }),
      ),
    );
    for (const r of results.slice(0, 2)) expect(unwrap(r).orderId).toBe(first.orderId);
    expect(results.filter((r) => r.ok)).toHaveLength(2 + 9);
    expect(results.filter((r) => !r.ok).map(code)).toEqual(Array(9).fill("ACCESS_ORDER_LIMIT"));
    const saved = await ownerTestDb().$client.query<{ n: number }>(
      "select count(*)::int as n from orders where restaurant_id = $1",
      [m.restaurantId],
    );
    expect(saved.rows[0]!.n).toBe(10);
  });
});

/** Idas ao banco do envio de um pedido pelo celular (o mesmo antes e depois da 028). */
const SUBMIT_ROUND_TRIPS = 22;

async function tabletToken(env: TestEnv, m: RequestContext, tableId: string) {
  const row = async () =>
    (
      await ownerTestDb().$client.query<{ version: number; tablet_token: string | null }>(
        "select version, tablet_token from dining_tables where id = $1",
        [tableId],
      )
    ).rows[0]!;
  const before = await row();
  if (!before.tablet_token) unwrap(await createTabletLink(env.deps, m, { tableId, version: before.version }));
  return (await row()).tablet_token!;
}

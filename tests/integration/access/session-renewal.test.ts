import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { ownerTestDb, testEnv } from "../harness";
import { countingEnv } from "../performance/counting";

/**
 * Renovação da sessão da equipe (ADR 0003): a sessão vale 7 dias e, no primeiro uso depois de 1 dia,
 * o Better Auth estica o prazo para mais 7 dias com um `update sessions`. Esse update é uma ida a
 * mais ao banco, então tem de acontecer uma vez por dia por sessão, e não a cada requisição (toda
 * tela, atualização automática e Server Action lê a sessão).
 */
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const WEEK_SECONDS = 7 * 24 * 60 * 60;

describe("renovação da sessão da equipe (uma vez por dia)", () => {
  let counting: ReturnType<typeof countingEnv>;
  let start: number;

  beforeEach(() => {
    // Só o relógio do JavaScript (o Better Auth decide pela hora daqui); a conexão com o banco segue.
    vi.useFakeTimers({ toFake: ["Date"] });
    start = Date.parse("2026-12-01T12:00:00Z");
    vi.setSystemTime(start);
    counting = countingEnv(testEnv());
  });
  afterEach(async () => {
    vi.useRealTimers();
    await counting.close();
  });

  async function signIn() {
    const auth = counting.deps.betterAuth;
    const email = `renova-${Math.random().toString(36).slice(2)}@teste.com.br`;
    await auth.api.signUpEmail({ body: { email, password: "senha-forte-123", name: "Ana" } });
    await ownerTestDb().execute(sql`update users set email_verified = true where email = ${email}`);
    const res = await auth.api.signInEmail({
      body: { email, password: "senha-forte-123" },
      asResponse: true,
    });
    const cookie = res.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    const { rows } = await ownerTestDb().$client.query<{ id: string }>(
      "select s.id from sessions s join users u on u.id = s.user_id where u.email = $1",
      [email],
    );
    return { cookie, sessionId: rows[0]!.id };
  }

  /** Uma requisição da equipe lendo a sessão, como faz `currentSession()`. */
  async function request(cookie: string, query?: { disableRefresh: boolean }) {
    counting.take();
    const { headers, response } = await counting.deps.betterAuth.api.getSession({
      headers: new Headers({ cookie }),
      query,
      returnHeaders: true,
    });
    return {
      user: response?.user.name ?? null,
      queries: counting.take(),
      setsCookie: headers.getSetCookie().some((c) => c.startsWith("better-auth.session_token=")),
      cookieMaxAge: headers
        .getSetCookie()
        .find((c) => c.startsWith("better-auth.session_token="))
        ?.match(/Max-Age=(\d+)/i)?.[1],
    };
  }

  async function expiresAt(sessionId: string) {
    const { rows } = await ownerTestDb().$client.query<{ expires_at: Date }>(
      "select expires_at from sessions where id = $1",
      [sessionId],
    );
    return rows[0]!.expires_at.getTime();
  }

  it("no mesmo dia, cada requisição só lê a sessão (1 consulta, sem update e sem cookie novo)", async () => {
    const { cookie, sessionId } = await signIn();
    const loginExpiry = await expiresAt(sessionId);
    expect(loginExpiry).toBe(start + 7 * DAY);

    const got = [];
    for (const later of [0, HOUR, 8 * HOUR, DAY - 1000]) {
      vi.setSystemTime(start + later);
      got.push(await request(cookie));
    }

    expect(got).toEqual(
      Array(4).fill({ user: "Ana", queries: 1, setsCookie: false, cookieMaxAge: undefined }),
    );
    expect(await expiresAt(sessionId)).toBe(loginExpiry);
  });

  it("depois de 1 dia, a primeira requisição renova por mais 7 dias e as seguintes do dia não", async () => {
    const { cookie, sessionId } = await signIn();

    vi.setSystemTime(start + DAY + 1000);
    const renewal = await request(cookie);
    expect(renewal).toEqual({
      user: "Ana",
      queries: 2,
      setsCookie: true,
      cookieMaxAge: String(WEEK_SECONDS),
    });
    const renewedExpiry = await expiresAt(sessionId);
    expect(renewedExpiry).toBe(start + DAY + 1000 + 7 * DAY);

    // Atualização automática do Caixa e da Cozinha o resto do dia: 1 consulta cada, nenhum update.
    const rest = [];
    for (let i = 1; i <= 20; i++) {
      vi.setSystemTime(start + DAY + 1000 + i * HOUR);
      rest.push((await request(cookie)).queries);
    }
    expect(rest).toEqual(Array(20).fill(1));
    expect(await expiresAt(sessionId)).toBe(renewedExpiry);

    // No dia seguinte ao da renovação, renova de novo uma vez.
    vi.setSystemTime(start + 2 * DAY + 2000);
    expect((await request(cookie)).queries).toBe(2);
    expect((await request(cookie)).queries).toBe(1);
  });

  it("quem usa todo dia segue entrando depois de 7 dias", async () => {
    const { cookie } = await signIn();
    const updates = [];
    for (let day = 1; day <= 10; day++) {
      vi.setSystemTime(start + day * DAY + day * 1000);
      updates.push((await request(cookie)).queries - 1, (await request(cookie)).queries - 1);
    }
    // 1 update por dia (na primeira requisição), 0 na segunda.
    expect(updates).toEqual(Array(10).fill([1, 0]).flat());
    expect((await request(cookie)).user).toBe("Ana");
  });

  it("sem uso por mais de 7 dias a sessão vence", async () => {
    const { cookie } = await signIn();
    vi.setSystemTime(start + 7 * DAY + 1000);
    expect((await request(cookie)).user).toBeNull();
  });

  it("a leitura do aviso de erro (disableRefresh) nunca renova, nem com a renovação vencida", async () => {
    const { cookie, sessionId } = await signIn();
    const loginExpiry = await expiresAt(sessionId);
    vi.setSystemTime(start + 3 * DAY);

    expect(await request(cookie, { disableRefresh: true })).toEqual({
      user: "Ana",
      queries: 1,
      setsCookie: false,
      cookieMaxAge: undefined,
    });
    expect(await expiresAt(sessionId)).toBe(loginExpiry);
  });
});

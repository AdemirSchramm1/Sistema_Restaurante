import { describe, it, expect, vi } from "vitest";
import { sql } from "drizzle-orm";
import { ownerTestDb, testEnv } from "./harness";
import { signUpRestaurant } from "../../src/application/access/sign-up-restaurant";
import { DEFAULT_GROUP_TREE } from "../../src/domain/inventory/default-tree";
import { refusingTenant, withRepos } from "./access/faults";

const input = {
  restaurantName: "Cantina da Praça",
  userName: "Ana",
  email: "Ana@Exemplo.com.br",
  password: "senha-forte-123",
};

describe("criar a conta do restaurante (spec 001, US5.1)", () => {
  it("cria restaurante, gerente, árvore padrão e quarentena", async () => {
    const env = testEnv();
    const r = await signUpRestaurant(env.deps, input, { channel: "test" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const db = ownerTestDb();
    const id = r.value.restaurantId;

    // Spec 021, revisão de 2026-12-04: o restaurante novo já nasce no modo Comanda.
    const rest = await db.execute(sql`select name, timezone, tab_mode from restaurants where id = ${id}`);
    expect(rest.rows[0]).toEqual({
      name: "Cantina da Praça",
      timezone: "America/Sao_Paulo",
      tab_mode: "CARD",
    });

    const roles =
      await db.execute(sql`select mr.role from membership_roles mr join memberships m on m.id = mr.membership_id
      where m.restaurant_id = ${id} and m.user_id = ${r.value.userId} and m.active`);
    expect(roles.rows).toEqual([{ role: "MANAGER" }]);

    const groups = await db.execute(
      sql`select count(*)::int as n from item_groups where restaurant_id = ${id} and is_system`,
    );
    expect((groups.rows[0] as { n: number }).n).toBe(DEFAULT_GROUP_TREE.length);
    const subs = await db.execute(
      sql`select count(*)::int as n from item_subgroups where restaurant_id = ${id}`,
    );
    expect((subs.rows[0] as { n: number }).n).toBe(
      DEFAULT_GROUP_TREE.reduce((n, g) => n + g.subgroups.length, 0),
    );

    // Spec 002, US3: a tela de locais saiu e as tabelas também.
    const q = await db.execute(
      sql`select to_regclass('locations') as l, to_regclass('item_locations') as il`,
    );
    expect(q.rows[0]).toEqual({ l: null, il: null });

    const user = await db.execute(sql`select email from users where id = ${r.value.userId}`);
    expect(user.rows[0]).toEqual({ email: "ana@exemplo.com.br" });

    const audit = await db.execute(
      sql`select entity, action from audit_log where restaurant_id = ${id} and entity = 'restaurant'`,
    );
    expect(audit.rows).toEqual([{ entity: "restaurant", action: "CREATE" }]);
  });

  it("recusa e-mail já cadastrado", async () => {
    const env = testEnv();
    await signUpRestaurant(env.deps, input, { channel: "test" });
    const r = await signUpRestaurant(
      env.deps,
      { ...input, email: "ana@exemplo.com.br" },
      { channel: "test" },
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe("EMAIL_IN_USE");
  });

  it("recusa senha curta", async () => {
    const env = testEnv();
    const r = await signUpRestaurant(env.deps, { ...input, password: "123" }, { channel: "test" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe("WEAK_PASSWORD");
  });
});

/** Spec 026, US2: validações, corrida e compensação do cadastro. */
describe("criar a conta do restaurante: recusas e falhas no meio (spec 026)", () => {
  const origin = { channel: "test" } as const;
  const usersWith = async (email: string) =>
    (await ownerTestDb().execute(sql`select count(*)::int as n from users where email = ${email}`)).rows[0]!
      .n;
  const restaurantCount = async () =>
    (await ownerTestDb().execute(sql`select count(*)::int as n from restaurants`)).rows[0]!.n;

  it("nome do restaurante com menos de 2 ou mais de 120 letras e nome da pessoa curto → VALIDATION", async () => {
    const env = testEnv();
    for (const [patch, field] of [
      [{ restaurantName: " X " }, "restaurantName"],
      [{ restaurantName: "X".repeat(121) }, "restaurantName"],
      [{ userName: "A" }, "userName"],
    ] as const) {
      expect(await signUpRestaurant(env.deps, { ...input, ...patch }, origin)).toMatchObject({
        ok: false,
        error: { code: "VALIDATION", field },
      });
    }
    expect(await usersWith("ana@exemplo.com.br")).toBe(0);
  });

  it("dois cadastros com o mesmo e-mail ao mesmo tempo: um vale, o outro → EMAIL_IN_USE", async () => {
    const env = testEnv();
    const both = await Promise.all([
      signUpRestaurant(env.deps, input, origin),
      signUpRestaurant(env.deps, { ...input, restaurantName: "Outra Cantina" }, origin),
    ]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    expect(both.find((r) => !r.ok)).toMatchObject({ ok: false, error: { code: "EMAIL_IN_USE" } });
    expect(await usersWith("ana@exemplo.com.br")).toBe(1);
    expect(await restaurantCount()).toBe(1);
  });

  it("falha no meio da gravação: o erro sobe e o login criado sai", async () => {
    const env = testEnv();
    const failing = withRepos(env.deps, (r) => ({
      ...r,
      groups: {
        ...r.groups,
        seedDefaultTree: async () => {
          throw new Error("falha no meio");
        },
      },
    }));
    await expect(signUpRestaurant(failing, input, origin)).rejects.toThrow("falha no meio");
    expect(await usersWith("ana@exemplo.com.br")).toBe(0);
    expect(await restaurantCount()).toBe(0);
  });

  it("transação recusada: devolve a recusa e o login criado sai", async () => {
    const env = testEnv();
    expect(await signUpRestaurant(refusingTenant(env.deps), input, origin)).toMatchObject({
      ok: false,
      error: { code: "STALE_RECORD" },
    });
    expect(await usersWith("ana@exemplo.com.br")).toBe(0);
  });

  it("falha ao mandar o e-mail de confirmação não desfaz o cadastro (spec 025, R2)", async () => {
    const env = testEnv();
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const mailDown = {
      ...env.deps,
      auth: {
        ...env.deps.auth,
        sendEmailConfirmation: async () => {
          throw new Error("provedor fora do ar");
        },
      },
    };
    const r = await signUpRestaurant(mailDown, input, origin);
    expect(r.ok).toBe(true);
    expect(await usersWith("ana@exemplo.com.br")).toBe(1);
    expect(await restaurantCount()).toBe(1);
    expect(logged).toHaveBeenCalledWith(
      "Falha ao mandar o e-mail de confirmação do cadastro",
      expect.any(Error),
    );
    logged.mockRestore();
  });
});

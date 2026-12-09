import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { addMember, newRestaurant, ownerTestDb, testEnv } from "../harness";
import { listMembers, setMemberActive, setMemberRoles } from "../../../src/application/access/members";
import { resolveContext } from "../../../src/application/access/resolve-context";
import { createGroup } from "../../../src/application/inventory/groups";

async function versionOf(
  env: ReturnType<typeof testEnv>,
  ctx: Awaited<ReturnType<typeof newRestaurant>>,
  membershipId: string,
) {
  const r = await listMembers(env.deps, ctx);
  if (!r.ok) throw new Error("listMembers");
  return r.value.find((m) => m.membershipId === membershipId)!.version;
}

describe("membros (US5, FR-002)", () => {
  it("não deixa tirar o papel do único gerente nem desativá-lo", async () => {
    const env = testEnv();
    const manager = await newRestaurant(env, "TABLE");
    const v = await versionOf(env, manager, manager.membershipId);
    expect(await setMemberRoles(env.deps, manager, manager.membershipId, v, ["CHEF"])).toMatchObject({
      ok: false,
      error: { code: "LAST_MANAGER" },
    });
    expect(await setMemberActive(env.deps, manager, manager.membershipId, v, false)).toMatchObject({
      ok: false,
      error: { code: "LAST_MANAGER" },
    });
  });

  it("muda papéis com trava otimista e registra na auditoria", async () => {
    const env = testEnv();
    const manager = await newRestaurant(env, "TABLE");
    const chef = await addMember(env, manager, ["CHEF"]);
    const v = await versionOf(env, manager, chef.membershipId);
    expect((await setMemberRoles(env.deps, manager, chef.membershipId, v, ["CHEF", "BUYER"])).ok).toBe(true);
    expect(await setMemberRoles(env.deps, manager, chef.membershipId, v, ["CHEF"])).toMatchObject({
      ok: false,
      error: { code: "STALE_RECORD" },
    });
    const audit = await ownerTestDb().execute(
      sql`select entity, action, changes from audit_log where entity = 'membership'`,
    );
    expect(audit.rows).toEqual([
      { entity: "membership", action: "UPDATE", changes: { roles: [["CHEF"], ["BUYER", "CHEF"]] } },
    ]);
  });

  it("chef não muda papéis", async () => {
    const env = testEnv();
    const manager = await newRestaurant(env, "TABLE");
    const chef = await addMember(env, manager, ["CHEF"]);
    const v = await versionOf(env, manager, chef.membershipId);
    expect(await setMemberRoles(env.deps, chef, chef.membershipId, v, ["MANAGER"])).toMatchObject({
      ok: false,
      error: { code: "FORBIDDEN" },
    });
  });

  it("membro desativado perde o acesso, e o histórico mantém o usuário dele", async () => {
    const env = testEnv();
    const manager = await newRestaurant(env, "TABLE");
    const other = await addMember(env, manager, ["MANAGER"], "Segundo gerente");
    expect(
      (await createGroup(env.deps, other, { name: "Eventos", storageClass: "OTHER_NON_FOOD", inCogs: false }))
        .ok,
    ).toBe(true);
    const v = await versionOf(env, manager, other.membershipId);
    expect((await setMemberActive(env.deps, manager, other.membershipId, v, false)).ok).toBe(true);
    expect(await resolveContext(env.deps, other.userId, { channel: "test" })).toBeNull();
    const audit = await ownerTestDb().execute(
      sql`select user_id from audit_log where entity = 'item_group' and action = 'CREATE'`,
    );
    expect(audit.rows).toEqual([{ user_id: other.userId }]);
    const v2 = await versionOf(env, manager, other.membershipId);
    expect((await setMemberActive(env.deps, manager, other.membershipId, v2, true)).ok).toBe(true);
    expect(await resolveContext(env.deps, other.userId, { channel: "test" })).not.toBeNull();
  });

  it("sem user.manage não lista a equipe nem desativa ninguém, e a recusa fica na auditoria (spec 026)", async () => {
    const env = testEnv();
    const manager = await newRestaurant(env, "TABLE");
    const chef = await addMember(env, manager, ["CHEF"]);
    const v = await versionOf(env, manager, manager.membershipId);
    expect(await listMembers(env.deps, chef)).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    expect(await setMemberActive(env.deps, chef, manager.membershipId, v, false)).toMatchObject({
      ok: false,
      error: { code: "FORBIDDEN" },
    });
    expect(await versionOf(env, manager, manager.membershipId)).toBe(v);
    const denied = await ownerTestDb().execute(
      sql`select entity, entity_id, action from audit_log where action = 'DENIED' and user_id = ${chef.userId} order by entity_id nulls first`,
    );
    expect(denied.rows).toEqual([
      { entity: "membership", entity_id: null, action: "DENIED" },
      { entity: "membership", entity_id: manager.membershipId, action: "DENIED" },
    ]);
  });

  it("papéis inválidos → VALIDATION; desativar com versão velha → STALE_RECORD; sem mudança não grava auditoria (spec 026)", async () => {
    const env = testEnv();
    const manager = await newRestaurant(env, "TABLE");
    const chef = await addMember(env, manager, ["CHEF"]);
    const v = await versionOf(env, manager, chef.membershipId);
    expect(await setMemberRoles(env.deps, manager, chef.membershipId, v, ["CHEFE"])).toMatchObject({
      ok: false,
      error: { code: "VALIDATION", field: "roles" },
    });
    expect((await setMemberRoles(env.deps, manager, chef.membershipId, v, ["CHEF"])).ok).toBe(true);
    const v2 = await versionOf(env, manager, chef.membershipId);
    expect(await setMemberActive(env.deps, manager, chef.membershipId, v, false)).toMatchObject({
      ok: false,
      error: { code: "STALE_RECORD" },
    });
    expect((await setMemberActive(env.deps, manager, chef.membershipId, v2, true)).ok).toBe(true);
    const audit = await ownerTestDb().execute(sql`select action from audit_log where entity = 'membership'`);
    expect(audit.rows).toEqual([]);
    expect(await resolveContext(env.deps, chef.userId, { channel: "test" })).not.toBeNull();
  });

  it("restaurante que não existe: sem linha e sem membros (spec 026)", async () => {
    const env = testEnv();
    const r = await env.deps.tenant(env.deps.ids.next(), async (repos) => ({
      ok: true as const,
      value: [await repos.restaurants.get(), await repos.members.list()],
    }));
    expect(r).toEqual({ ok: true, value: [null, []] });
  });

  it("vínculo sem papel nenhum aparece com a lista de papéis vazia (spec 026)", async () => {
    const env = testEnv();
    const manager = await newRestaurant(env, "TABLE");
    const none = await addMember(env, manager, [], "Sem Papel");
    const r = await listMembers(env.deps, manager);
    if (!r.ok) throw new Error("listMembers");
    expect(r.value.find((m) => m.membershipId === none.membershipId)?.roles).toEqual([]);
  });
});

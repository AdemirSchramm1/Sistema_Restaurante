import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { createHash } from "node:crypto";
import { addMember, newRestaurant, ownerTestDb, testEnv } from "../harness";
import { inviteMember } from "../../../src/application/access/invite-member";
import { acceptInvitation, peekInvitation } from "../../../src/application/access/accept-invitation";
import { revokeInvitation } from "../../../src/application/access/revoke-invitation";
import { resolveContext } from "../../../src/application/access/resolve-context";
import { listPendingInvitations } from "../../../src/application/access/members";
import { withRepos } from "./faults";

const tokenFrom = (text: string) => {
  const m = /\/convite\/([A-Za-z0-9_-]+)/.exec(text);
  if (!m?.[1]) throw new Error("link do convite não encontrado");
  return m[1];
};

describe("convites (US5, FR-002)", () => {
  it("grava só o hash do token e manda o link por e-mail", async () => {
    const env = testEnv();
    const manager = await newRestaurant(env, "TABLE", "Cantina da Ana");
    const r = await inviteMember(env.deps, manager, { email: " Chef@Exemplo.com ", roles: ["CHEF"] });
    expect(r.ok).toBe(true);
    const mail = env.mailer.last("chef@exemplo.com");
    expect(mail?.text).toContain("Cantina da Ana");
    const token = tokenFrom(mail!.text);
    const rows = await ownerTestDb().execute(sql`select email, token_hash, status, roles from invitations`);
    expect(rows.rows).toEqual([
      {
        email: "chef@exemplo.com",
        token_hash: createHash("sha256").update(token).digest("hex"),
        status: "PENDING",
        roles: "{CHEF}",
      },
    ]);
  });

  it("convite pendente repetido → INVITATION_PENDING", async () => {
    const env = testEnv();
    const manager = await newRestaurant(env, "TABLE");
    await inviteMember(env.deps, manager, { email: "chef@exemplo.com", roles: ["CHEF"] });
    const again = await inviteMember(env.deps, manager, { email: "chef@exemplo.com", roles: ["BUYER"] });
    expect(again).toMatchObject({ ok: false, error: { code: "INVITATION_PENDING" } });
  });

  it("e-mail de membro de outro restaurante → EMAIL_BELONGS_TO_OTHER_RESTAURANT; do mesmo → ALREADY_MEMBER", async () => {
    const env = testEnv();
    const a = await newRestaurant(env, "TABLE", "Restaurante A");
    const b = await newRestaurant(env, "TABLE", "Restaurante B");
    const emailA = (await ownerTestDb().execute(sql`select email from users where id = ${a.userId}`)).rows[0]!
      .email as string;
    expect(await inviteMember(env.deps, b, { email: emailA, roles: ["CHEF"] })).toMatchObject({
      ok: false,
      error: { code: "EMAIL_BELONGS_TO_OTHER_RESTAURANT" },
    });
    expect(await inviteMember(env.deps, a, { email: emailA, roles: ["CHEF"] })).toMatchObject({
      ok: false,
      error: { code: "ALREADY_MEMBER" },
    });
  });

  it("só quem tem user.invite convida", async () => {
    const env = testEnv();
    const manager = await newRestaurant(env, "TABLE");
    const chef = await addMember(env, manager, ["CHEF"]);
    expect(await inviteMember(env.deps, chef, { email: "x@exemplo.com", roles: ["CHEF"] })).toMatchObject({
      ok: false,
      error: { code: "FORBIDDEN" },
    });
  });

  it("aceitar cria o usuário e o vínculo com os papéis do convite", async () => {
    const env = testEnv();
    const manager = await newRestaurant(env, "TABLE");
    await inviteMember(env.deps, manager, { email: "chef@exemplo.com", roles: ["CHEF", "BUYER"] });
    const token = tokenFrom(env.mailer.last("chef@exemplo.com")!.text);
    const r = await acceptInvitation(
      env.deps,
      { token, name: "Chef Ana", password: "senha-forte-123" },
      { channel: "test" },
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const ctx = await resolveContext(env.deps, r.value.userId, { channel: "test" });
    expect(ctx?.restaurantId).toBe(manager.restaurantId);
    expect([...(ctx?.roles ?? [])].sort()).toEqual(["BUYER", "CHEF"]);
    const status = await ownerTestDb().execute(sql`select status from invitations`);
    expect(status.rows).toEqual([{ status: "ACCEPTED" }]);
    expect(
      await acceptInvitation(
        env.deps,
        { token, name: "Outra", password: "senha-forte-123" },
        { channel: "test" },
      ),
    ).toMatchObject({
      ok: false,
      error: { code: "INVITATION_INVALID" },
    });
  });

  it("token revogado → INVITATION_INVALID; token desconhecido também", async () => {
    const env = testEnv();
    const manager = await newRestaurant(env, "TABLE");
    const inv = await inviteMember(env.deps, manager, { email: "chef@exemplo.com", roles: ["CHEF"] });
    if (!inv.ok) throw new Error("convite");
    const token = tokenFrom(env.mailer.last()!.text);
    expect((await revokeInvitation(env.deps, manager, inv.value.invitationId)).ok).toBe(true);
    const input = { token, name: "Chef", password: "senha-forte-123" };
    expect(await acceptInvitation(env.deps, input, { channel: "test" })).toMatchObject({
      ok: false,
      error: { code: "INVITATION_INVALID" },
    });
    expect(
      await acceptInvitation(env.deps, { ...input, token: "inexistente" }, { channel: "test" }),
    ).toMatchObject({
      ok: false,
      error: { code: "INVITATION_INVALID" },
    });
  });

  it("depois de 7 dias → INVITATION_EXPIRED, e o e-mail pode ser convidado de novo", async () => {
    const env = testEnv();
    const manager = await newRestaurant(env, "TABLE");
    await inviteMember(env.deps, manager, { email: "chef@exemplo.com", roles: ["CHEF"] });
    const token = tokenFrom(env.mailer.last()!.text);
    env.clock.advance(7 * 24 * 3600 * 1000 + 1000);
    expect(
      await acceptInvitation(
        env.deps,
        { token, name: "Chef", password: "senha-forte-123" },
        { channel: "test" },
      ),
    ).toMatchObject({
      ok: false,
      error: { code: "INVITATION_EXPIRED" },
    });
    expect((await inviteMember(env.deps, manager, { email: "chef@exemplo.com", roles: ["CHEF"] })).ok).toBe(
      true,
    );
  });
});

/** Spec 026, US2: o que a medição de cobertura achou sem teste no convite. */
describe("convites: recusas, corridas e compensações (spec 026)", () => {
  const origin = { channel: "test" } as const;
  const password = "senha-forte-123";

  async function invited(env: ReturnType<typeof testEnv>, email = "chef@exemplo.com") {
    const manager = await newRestaurant(env, "TABLE", "Cantina da Ana");
    const inv = await inviteMember(env.deps, manager, { email, roles: ["CHEF"] });
    if (!inv.ok) throw new Error("convite");
    return { manager, invitationId: inv.value.invitationId, token: tokenFrom(env.mailer.last(email)!.text) };
  }
  const usersWith = async (email: string) =>
    (await ownerTestDb().execute(sql`select count(*)::int as n from users where email = ${email}`)).rows[0]!
      .n;
  const statusOf = async (id: string) =>
    (await ownerTestDb().execute(sql`select status from invitations where id = ${id}`)).rows[0]!.status;

  it("a tela de aceite mostra o e-mail e o restaurante; token desconhecido → INVITATION_INVALID", async () => {
    const env = testEnv();
    const { token } = await invited(env);
    expect(await peekInvitation(env.deps, token)).toEqual({
      ok: true,
      value: { email: "chef@exemplo.com", restaurantName: "Cantina da Ana" },
    });
    expect(await peekInvitation(env.deps, "inexistente")).toMatchObject({
      ok: false,
      error: { code: "INVITATION_INVALID" },
    });
    const noRestaurant = withRepos(env.deps, (r) => ({
      ...r,
      restaurants: { ...r.restaurants, get: async () => null },
    }));
    expect(await peekInvitation(noRestaurant, token)).toEqual({
      ok: true,
      value: { email: "chef@exemplo.com", restaurantName: "" },
    });
  });

  it("nome curto e senha fraca são recusados antes de criar o login", async () => {
    const env = testEnv();
    const { token, invitationId } = await invited(env);
    expect(await acceptInvitation(env.deps, { token, name: " A ", password }, origin)).toMatchObject({
      ok: false,
      error: { code: "VALIDATION", field: "name" },
    });
    expect(
      await acceptInvitation(env.deps, { token, name: "Chef", password: "1234567" }, origin),
    ).toMatchObject({
      ok: false,
      error: { code: "WEAK_PASSWORD", field: "password" },
    });
    expect(await usersWith("chef@exemplo.com")).toBe(0);
    expect(await statusOf(invitationId)).toBe("PENDING");
  });

  it("convite que some no meio → INVITATION_INVALID, sem login", async () => {
    const env = testEnv();
    const { token } = await invited(env);
    const gone = withRepos(env.deps, (r) => ({
      ...r,
      invitations: { ...r.invitations, get: async () => null },
    }));
    expect(await acceptInvitation(gone, { token, name: "Chef", password }, origin)).toMatchObject({
      ok: false,
      error: { code: "INVITATION_INVALID" },
    });
    expect(await usersWith("chef@exemplo.com")).toBe(0);
  });

  it("e-mail que já tem login (sem restaurante) → EMAIL_IN_USE, e o convite continua pendente", async () => {
    const env = testEnv();
    const { token, invitationId } = await invited(env);
    expect((await env.deps.auth.createUser({ email: "chef@exemplo.com", password, name: "Outro" })).ok).toBe(
      true,
    );
    expect(await acceptInvitation(env.deps, { token, name: "Chef", password }, origin)).toMatchObject({
      ok: false,
      error: { code: "EMAIL_IN_USE" },
    });
    expect(await statusOf(invitationId)).toBe("PENDING");
  });

  it("dois aceites do mesmo convite ao mesmo tempo: um vale, sobra um login e um vínculo", async () => {
    const env = testEnv();
    const { token, invitationId, manager } = await invited(env);
    const both = await Promise.all([
      acceptInvitation(env.deps, { token, name: "Chef Ana", password }, origin),
      acceptInvitation(env.deps, { token, name: "Chef Bia", password }, origin),
    ]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    const refused = both.find((r) => !r.ok);
    expect(refused && !refused.ok && ["EMAIL_IN_USE", "INVITATION_INVALID"]).toContain(
      refused && !refused.ok && refused.error.code,
    );
    expect(await usersWith("chef@exemplo.com")).toBe(1);
    const members = await ownerTestDb().execute(
      sql`select count(*)::int as n from memberships where restaurant_id = ${manager.restaurantId}`,
    );
    expect(members.rows[0]!.n).toBe(2);
    expect(await statusOf(invitationId)).toBe("ACCEPTED");
  });

  it("convite revogado enquanto alguém aceita: o aceite é recusado e o login criado no meio sai", async () => {
    const env = testEnv();
    const { token, invitationId, manager } = await invited(env);
    const racing = {
      ...env.deps,
      auth: {
        ...env.deps.auth,
        createUser: async (u: { email: string; password: string; name: string }) => {
          const created = await env.deps.auth.createUser(u);
          expect((await revokeInvitation(env.deps, manager, invitationId)).ok).toBe(true);
          return created;
        },
      },
    };
    expect(await acceptInvitation(racing, { token, name: "Chef", password }, origin)).toMatchObject({
      ok: false,
      error: { code: "INVITATION_INVALID" },
    });
    expect(await usersWith("chef@exemplo.com")).toBe(0);
    expect(await statusOf(invitationId)).toBe("REVOKED");
  });

  it("falha ao gravar o vínculo: o erro sobe, o login criado sai e o convite continua pendente", async () => {
    const env = testEnv();
    const { token, invitationId } = await invited(env);
    const failing = withRepos(env.deps, (r) => ({
      ...r,
      members: {
        ...r.members,
        create: async () => {
          throw new Error("falha no meio");
        },
      },
    }));
    await expect(acceptInvitation(failing, { token, name: "Chef", password }, origin)).rejects.toThrow(
      "falha no meio",
    );
    expect(await usersWith("chef@exemplo.com")).toBe(0);
    expect(await statusOf(invitationId)).toBe("PENDING");
  });

  it("convidar recusa e-mail inválido, papéis inválidos e e-mail de login sem restaurante", async () => {
    const env = testEnv();
    const manager = await newRestaurant(env, "TABLE");
    expect(await inviteMember(env.deps, manager, { email: "sem-arroba", roles: ["CHEF"] })).toMatchObject({
      ok: false,
      error: { code: "VALIDATION", field: "email" },
    });
    expect(await inviteMember(env.deps, manager, { email: "a@exemplo.com", roles: [] })).toMatchObject({
      ok: false,
      error: { code: "VALIDATION", field: "roles" },
    });
    expect((await env.deps.auth.createUser({ email: "solto@exemplo.com", password, name: "Solto" })).ok).toBe(
      true,
    );
    expect(
      await inviteMember(env.deps, manager, { email: "solto@exemplo.com", roles: ["CHEF"] }),
    ).toMatchObject({
      ok: false,
      error: { code: "EMAIL_IN_USE", field: "email" },
    });
    expect((await ownerTestDb().execute(sql`select count(*)::int as n from invitations`)).rows[0]!.n).toBe(0);
  });

  it('sem a linha do restaurante, o e-mail do convite diz só "restaurante"', async () => {
    const env = testEnv();
    const manager = await newRestaurant(env, "TABLE");
    const noName = withRepos(env.deps, (r) => ({
      ...r,
      restaurants: { ...r.restaurants, get: async () => null },
    }));
    expect((await inviteMember(noName, manager, { email: "chef@exemplo.com", roles: ["CHEF"] })).ok).toBe(
      true,
    );
    expect(env.mailer.last("chef@exemplo.com")?.text).toContain("restaurante");
  });

  it("revogar: só quem tem user.invite; convite que não está pendente → NOT_FOUND; mudou no meio → STALE_RECORD", async () => {
    const env = testEnv();
    const { manager, invitationId } = await invited(env);
    const chef = await addMember(env, manager, ["CHEF"]);
    expect(await revokeInvitation(env.deps, chef, invitationId)).toMatchObject({
      ok: false,
      error: { code: "FORBIDDEN" },
    });
    const denied = await ownerTestDb().execute(
      sql`select entity, entity_id, action from audit_log where action = 'DENIED' and user_id = ${chef.userId}`,
    );
    expect(denied.rows).toEqual([{ entity: "invitation", entity_id: invitationId, action: "DENIED" }]);

    const changedMeanwhile = withRepos(env.deps, (r) => ({
      ...r,
      invitations: {
        ...r.invitations,
        get: async (id: string) => {
          const inv = await r.invitations.get(id);
          await ownerTestDb().execute(sql`update invitations set version = version + 1 where id = ${id}`);
          return inv;
        },
      },
    }));
    expect(await revokeInvitation(changedMeanwhile, manager, invitationId)).toMatchObject({
      ok: false,
      error: { code: "STALE_RECORD" },
    });
    expect(await statusOf(invitationId)).toBe("PENDING");

    expect((await revokeInvitation(env.deps, manager, invitationId)).ok).toBe(true);
    expect(await revokeInvitation(env.deps, manager, invitationId)).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
    expect(await revokeInvitation(env.deps, manager, env.deps.ids.next())).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
  });

  it("convites pendentes: o gerente vê sem o hash do token; o chef não vê", async () => {
    const env = testEnv();
    const { manager, invitationId } = await invited(env);
    const other = await inviteMember(env.deps, manager, { email: "bia@exemplo.com", roles: ["BUYER"] });
    if (!other.ok) throw new Error("convite");
    expect((await revokeInvitation(env.deps, manager, other.value.invitationId)).ok).toBe(true);
    const r = await listPendingInvitations(env.deps, manager);
    if (!r.ok) throw new Error("listPendingInvitations");
    expect(r.value.map((i) => [i.id, i.email, i.roles, i.status])).toEqual([
      [invitationId, "chef@exemplo.com", ["CHEF"], "PENDING"],
    ]);
    expect(r.value.every((i) => !("tokenHash" in i))).toBe(true);
    const chef = await addMember(env, manager, ["CHEF"]);
    expect(await listPendingInvitations(env.deps, chef)).toMatchObject({
      ok: false,
      error: { code: "FORBIDDEN" },
    });
  });
});

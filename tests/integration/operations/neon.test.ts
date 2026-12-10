import { describe, it, expect } from "vitest";
import { neonApi } from "../../../scripts/operacao/neon";

/**
 * Cliente mínimo da API do Neon usado pelo simulado de restauração (docs/sistema/07-operacao.md):
 * cria a branch num ponto do passado, espera as operações terminarem, pega a URL e apaga a branch.
 * Sem rede: um `fetch` falso grava as chamadas.
 */

type Call = { method: string; url: string; body: unknown; auth: string | null };

function fakeFetch(responses: Array<{ status: number; body?: unknown }>) {
  const calls: Call[] = [];
  const fetch = async (url: string | URL | Request, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    calls.push({
      method: init?.method ?? "GET",
      url: String(url),
      body: init?.body ? JSON.parse(String(init.body)) : null,
      auth: headers.get("authorization"),
    });
    const next = responses.shift();
    if (!next) throw new Error(`chamada inesperada: ${init?.method ?? "GET"} ${String(url)}`);
    return new Response(next.body === undefined ? null : JSON.stringify(next.body), {
      status: next.status,
    });
  };
  return { fetch: fetch as typeof globalThis.fetch, calls };
}

const base = "https://console.neon.tech/api/v2/projects/proj-1";
const options = {
  apiKey: "chave",
  projectId: "proj-1",
  database: "neondb",
  role: "neondb_owner",
  sleep: async () => {},
};

describe("cliente da API do Neon do simulado", () => {
  it("cria a branch no ponto do passado, com compute, e espera a operação terminar", async () => {
    const { fetch, calls } = fakeFetch([
      {
        status: 201,
        body: { branch: { id: "br-1" }, operations: [{ id: "op-1", status: "running" }] },
      },
      { status: 200, body: { operation: { id: "op-1", status: "running" } } },
      { status: 200, body: { operation: { id: "op-1", status: "finished" } } },
    ]);
    const neon = neonApi({ ...options, parentBranchId: "br-main", fetch });

    const id = await neon.createBranch({
      name: "simulado-2026-12-10",
      parentTimestamp: new Date("2026-12-10T11:59:00Z"),
    });

    expect(id).toBe("br-1");
    expect(calls[0]).toEqual({
      method: "POST",
      url: `${base}/branches`,
      auth: "Bearer chave",
      body: {
        branch: {
          name: "simulado-2026-12-10",
          parent_id: "br-main",
          parent_timestamp: "2026-12-10T11:59:00.000Z",
        },
        endpoints: [{ type: "read_write" }],
      },
    });
    expect(calls.slice(1).map((c) => [c.method, c.url])).toEqual([
      ["GET", `${base}/operations/op-1`],
      ["GET", `${base}/operations/op-1`],
    ]);
  });

  it("sem branch de produção informada, a branch nasce da branch padrão do projeto", async () => {
    const { fetch, calls } = fakeFetch([{ status: 201, body: { branch: { id: "br-2" }, operations: [] } }]);
    await neonApi({ ...options, fetch }).createBranch({
      name: "x",
      parentTimestamp: new Date("2026-12-10T00:00:00Z"),
    });
    expect((calls[0]!.body as { branch: object }).branch).toEqual({
      name: "x",
      parent_timestamp: "2026-12-10T00:00:00.000Z",
    });
  });

  it("falha com a mensagem do Neon quando o ponto está fora da janela de histórico", async () => {
    const { fetch } = fakeFetch([
      { status: 400, body: { message: "timestamp is outside of the history retention window" } },
    ]);
    await expect(
      neonApi({ ...options, fetch }).createBranch({ name: "x", parentTimestamp: new Date(0) }),
    ).rejects.toThrow(/400.*history retention window/);
  });

  it("falha quando a operação do Neon termina em erro", async () => {
    const { fetch } = fakeFetch([
      { status: 201, body: { branch: { id: "br-1" }, operations: [{ id: "op-1", status: "running" }] } },
      { status: 200, body: { operation: { id: "op-1", status: "failed", error: "sem espaço" } } },
    ]);
    await expect(
      neonApi({ ...options, fetch }).createBranch({ name: "x", parentTimestamp: new Date(0) }),
    ).rejects.toThrow(/op-1.*failed/);
  });

  it("tenta de novo quando o Neon responde 423 (recurso ocupado) ou 503", async () => {
    const { fetch, calls } = fakeFetch([
      { status: 423, body: { message: "locked" } },
      { status: 503 },
      { status: 200, body: { uri: "postgresql://neondb_owner:s@ep-1.neon.tech/neondb" } },
    ]);
    const uri = await neonApi({ ...options, fetch }).connectionUri("br-1");
    expect(uri).toBe("postgresql://neondb_owner:s@ep-1.neon.tech/neondb");
    expect(calls).toHaveLength(3);
    expect(calls[2]!.url).toBe(
      `${base}/connection_uri?branch_id=br-1&database_name=neondb&role_name=neondb_owner`,
    );
  });

  it("desiste depois de 5 tentativas ocupadas", async () => {
    const { fetch } = fakeFetch(Array.from({ length: 5 }, () => ({ status: 423, body: {} })));
    await expect(neonApi({ ...options, fetch }).connectionUri("br-1")).rejects.toThrow(/423/);
  });

  it("apaga a branch do simulado", async () => {
    const { fetch, calls } = fakeFetch([{ status: 200, body: { branch: { id: "br-1" }, operations: [] } }]);
    await neonApi({ ...options, fetch }).deleteBranch("br-1");
    expect([calls[0]!.method, calls[0]!.url]).toEqual(["DELETE", `${base}/branches/br-1`]);
  });
});

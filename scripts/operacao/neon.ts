/**
 * Cliente mínimo da API v2 do Neon para o simulado de restauração
 * (https://neon.com/docs/reference/api). Usa só: criar branch num ponto do passado, esperar as
 * operações, pegar a URL de conexão e apagar a branch.
 */

const API = "https://console.neon.tech/api/v2";
const ATTEMPTS = 5;

export type NeonOptions = {
  apiKey: string;
  projectId: string;
  /** Branch de produção; sem ela, o Neon usa a branch padrão do projeto. */
  parentBranchId?: string;
  database: string;
  role: string;
  fetch?: typeof globalThis.fetch;
  sleep?: (ms: number) => Promise<void>;
};

type Operation = { id: string; status: string; error?: string };

export function neonApi(o: NeonOptions) {
  const fetch = o.fetch ?? globalThis.fetch;
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const project = `${API}/projects/${encodeURIComponent(o.projectId)}`;

  /** 423 (recurso ocupado por outra operação) e 503 podem ser repetidos, segundo a documentação. */
  async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      const res = await fetch(url, {
        method,
        headers: {
          authorization: `Bearer ${o.apiKey}`,
          accept: "application/json",
          ...(body ? { "content-type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      if ((res.status === 423 || res.status === 503) && attempt < ATTEMPTS) {
        await sleep(2000 * attempt);
        continue;
      }
      const text = await res.text();
      if (!res.ok) throw new Error(`Neon ${method} ${url}: ${res.status} ${text}`);
      return (text ? JSON.parse(text) : {}) as T;
    }
  }

  async function waitFor(operations: Operation[]) {
    for (const op of operations) {
      let current = op;
      while (current.status !== "finished") {
        if (["failed", "error", "cancelled", "skipped"].includes(current.status))
          throw new Error(`Operação ${current.id} do Neon: ${current.status} ${current.error ?? ""}`);
        await sleep(1000);
        current = (await call<{ operation: Operation }>("GET", `${project}/operations/${current.id}`))
          .operation;
      }
    }
  }

  return {
    async createBranch(b: { name: string; parentTimestamp: Date }): Promise<string> {
      const r = await call<{ branch: { id: string }; operations: Operation[] }>(
        "POST",
        `${project}/branches`,
        {
          branch: {
            name: b.name,
            ...(o.parentBranchId ? { parent_id: o.parentBranchId } : {}),
            parent_timestamp: b.parentTimestamp.toISOString(),
          },
          endpoints: [{ type: "read_write" }],
        },
      );
      await waitFor(r.operations ?? []);
      return r.branch.id;
    },

    async connectionUri(branchId: string): Promise<string> {
      const q = new URLSearchParams({ branch_id: branchId, database_name: o.database, role_name: o.role });
      return (await call<{ uri: string }>("GET", `${project}/connection_uri?${q}`)).uri;
    },

    async deleteBranch(branchId: string): Promise<void> {
      await call("DELETE", `${project}/branches/${encodeURIComponent(branchId)}`);
    },
  };
}

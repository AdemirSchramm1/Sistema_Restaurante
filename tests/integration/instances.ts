import { inject } from "vitest";
import { createDb } from "../../src/infra/db/db";
import { makeDeps } from "../../src/infra/deps";
import type { TestEnv } from "./harness";

/**
 * Outra instância do app (spec 028): o mesmo banco e o mesmo relógio, com pool, Better Auth e
 * limitador próprios, como duas funções da Vercel. Nada fica na memória de uma que a outra veja.
 */
export function otherInstance(env: TestEnv) {
  const db = createDb(inject("appUrl"), 5);
  const deps = makeDeps({
    db,
    mailer: env.mailer,
    clock: env.clock,
    appUrl: "http://localhost:3000",
    authSecret: "segredo-de-teste-com-mais-de-32-caracteres",
    photos: env.deps.photos,
  });
  return { deps, close: () => db.$client.end() };
}

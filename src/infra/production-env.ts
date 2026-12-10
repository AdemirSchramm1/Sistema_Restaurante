/**
 * Trava das variáveis na Vercel (docs/sistema/08-deploy.md, passo 5). Os padrões do código são para
 * o notebook: sem `MAILER` o e-mail vai para o log (com o link de redefinição de senha), sem
 * `MENU_PHOTOS` a foto fica na memória. Na Vercel (produção e homologação), configuração errada faz o
 * app recusar subir, em vez de vazar calado. A mensagem diz o nome da variável, nunca o valor.
 */
type Env = Record<string, string | undefined>;

const EXAMPLE_SECRET = "troque-por-um-segredo-longo-com-pelo-menos-32-caracteres";
const MIN_SECRET_LENGTH = 32;

function databaseUser(url: string | undefined): { user: string; password: string } | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return { user: decodeURIComponent(u.username), password: decodeURIComponent(u.password) };
  } catch {
    return null;
  }
}

export function productionEnvProblems(env: Env): string[] {
  if (env.VERCEL_ENV !== "production" && env.VERCEL_ENV !== "preview") return [];
  const problems: string[] = [];
  if (env.MAILER !== "resend") problems.push("MAILER tem de ser resend");
  if (env.MENU_PHOTOS !== "vercel-blob") problems.push("MENU_PHOTOS tem de ser vercel-blob");
  const secret = env.BETTER_AUTH_SECRET ?? "";
  if (secret.length < MIN_SECRET_LENGTH || secret === EXAMPLE_SECRET)
    problems.push("BETTER_AUTH_SECRET tem de ter 32 caracteres ou mais e não ser o do .env.example");
  const url = env.BETTER_AUTH_URL ?? "";
  if (!url.startsWith("https://") || url.endsWith("/"))
    problems.push("BETTER_AUTH_URL tem de começar com https:// e não terminar com /");
  const db = databaseUser(env.DATABASE_URL);
  if (db && /_owner$/.test(db.user))
    problems.push("DATABASE_URL não pode usar o dono do banco (neondb_owner): ele passa por cima do RLS");
  if (db && db.user === "app_login" && db.password === "app_login")
    problems.push("DATABASE_URL não pode usar a senha de desenvolvimento do app_login");
  if (env.DATABASE_MIGRATION_URL)
    problems.push("DATABASE_MIGRATION_URL não fica na Vercel: a migração roda do notebook");
  return problems;
}

export function assertProductionEnv(env: Env): void {
  const problems = productionEnvProblems(env);
  if (problems.length)
    throw new Error(`Configuração da Vercel recusada (docs/sistema/08-deploy.md): ${problems.join("; ")}`);
}

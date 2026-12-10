import { describe, expect, it } from "vitest";
import { assertProductionEnv, productionEnvProblems } from "./production-env";

const good = {
  VERCEL_ENV: "production",
  DATABASE_URL:
    "postgresql://app_login:Xy7-longa-e-aleatoria@ep-a-pooler.sa-east-1.aws.neon.tech/neondb?sslmode=require",
  BETTER_AUTH_SECRET: "q8Zt3v0yN6r1Lm5Wb2Kc9Hs4Pd7Fj0Ga",
  BETTER_AUTH_URL: "https://app.exemplo.com.br",
  MAILER: "resend",
  RESEND_API_KEY: "re_chave",
  MAIL_FROM: "OrderMenu <nao-responda@mail.exemplo.com.br>",
  MENU_PHOTOS: "vercel-blob",
};

// Na Vercel, configuração errada não pode virar vazamento calado (docs/sistema/08-deploy.md, passo 5).
describe("variáveis da produção e da homologação", () => {
  it("com tudo certo, nenhum problema", () => {
    expect(productionEnvProblems(good)).toEqual([]);
    expect(productionEnvProblems({ ...good, VERCEL_ENV: "preview" })).toEqual([]);
    expect(() => assertProductionEnv(good)).not.toThrow();
  });

  it("fora da Vercel (notebook, testes, CI) não confere nada", () => {
    expect(productionEnvProblems({ MAILER: "memory" })).toEqual([]);
    expect(productionEnvProblems({ ...good, VERCEL_ENV: "development", MAILER: "memory" })).toEqual([]);
  });

  it("e-mail fora do Resend escreveria os links de senha no log", () => {
    expect(productionEnvProblems({ ...good, MAILER: undefined })).toEqual(["MAILER tem de ser resend"]);
    expect(productionEnvProblems({ ...good, MAILER: "memory" })).toEqual(["MAILER tem de ser resend"]);
  });

  it("foto fora do Blob some com a instância", () => {
    expect(productionEnvProblems({ ...good, MENU_PHOTOS: "file" })).toEqual([
      "MENU_PHOTOS tem de ser vercel-blob",
    ]);
  });

  it("segredo curto ou o do exemplo assina sessões que qualquer um forja", () => {
    const msg = "BETTER_AUTH_SECRET tem de ter 32 caracteres ou mais e não ser o do .env.example";
    expect(productionEnvProblems({ ...good, BETTER_AUTH_SECRET: "curto" })).toEqual([msg]);
    expect(
      productionEnvProblems({
        ...good,
        BETTER_AUTH_SECRET: "troque-por-um-segredo-longo-com-pelo-menos-32-caracteres",
      }),
    ).toEqual([msg]);
  });

  it("endereço público tem de ser https e sem barra no fim", () => {
    const msg = "BETTER_AUTH_URL tem de começar com https:// e não terminar com /";
    expect(productionEnvProblems({ ...good, BETTER_AUTH_URL: "http://app.exemplo.com.br" })).toEqual([msg]);
    expect(productionEnvProblems({ ...good, BETTER_AUTH_URL: "https://app.exemplo.com.br/" })).toEqual([msg]);
  });

  it("o app não conecta com o dono do banco nem com o login de desenvolvimento", () => {
    const owner = "DATABASE_URL não pode usar o dono do banco (neondb_owner): ele passa por cima do RLS";
    const dev = "DATABASE_URL não pode usar a senha de desenvolvimento do app_login";
    expect(
      productionEnvProblems({
        ...good,
        DATABASE_URL: "postgresql://neondb_owner:s@ep-a-pooler.sa-east-1.aws.neon.tech/neondb",
      }),
    ).toEqual([owner]);
    expect(
      productionEnvProblems({
        ...good,
        DATABASE_URL: "postgres://app_login:app_login@ep-a.neon.tech/neondb",
      }),
    ).toEqual([dev]);
  });

  it("URL do banco ilegível fica para o erro de conexão", () => {
    expect(productionEnvProblems({ ...good, DATABASE_URL: "não é endereço" })).toEqual([]);
  });

  it("a URL do dono do banco não fica na Vercel", () => {
    expect(
      productionEnvProblems({ ...good, DATABASE_MIGRATION_URL: "postgresql://neondb_owner:s@h/db" }),
    ).toEqual(["DATABASE_MIGRATION_URL não fica na Vercel: a migração roda do notebook"]);
  });

  it("lista todos os problemas e não mostra nenhum valor", () => {
    const env = { ...good, MAILER: "memory", MENU_PHOTOS: "memory", BETTER_AUTH_SECRET: "segredo-curto-123" };
    expect(productionEnvProblems(env)).toHaveLength(3);
    expect(() => assertProductionEnv(env)).toThrow(
      /MAILER tem de ser resend; MENU_PHOTOS tem de ser vercel-blob; BETTER_AUTH_SECRET/,
    );
    let message = "";
    try {
      assertProductionEnv(env);
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).not.toContain("segredo-curto-123");
  });
});

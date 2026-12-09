# Tarefas: 023 — Proteção do login contra força bruta

Ordem: cada tarefa de código começa por um teste vermelho.

## Fase 1 — Base

- [x] T001 Teste: regras de FR-001, chaves e minutos de espera (`src/domain/access/attempt-limits.test.ts`)
- [x] T002 `src/domain/access/attempt-limits.ts`
- [x] T003 Teste de integração do limitador no PostgreSQL: conta, recusa, janela vence, devolve, apaga, rajada paralela, duas "instâncias", limpeza (`tests/integration/access/attempt-limiter.test.ts`)
- [x] T004 Migração `0022_rate_limits`, esquema Drizzle e `pg-attempt-limiter.ts`; tabela no `resetDatabase`

## Fase 2 — US1, US2, US3 telas

- [x] T005 Teste: guardas de entrar, esqueci a senha, redefinir, cadastro e convite (`src/application/access/attempt-guard.test.ts`)
- [x] T006 `attempt-guard.ts`, código `TOO_MANY_ATTEMPTS` e mensagem
- [x] T007 Teste de integração: login de verdade pelo Better Auth com o guarda (11ª senha errada recusada, senha certa zera, outro e-mail livre) (`tests/integration/access/sign-in-limits.test.ts`)
- [x] T008 Ações `signInAction`, `requestPasswordResetAction`, `resetPasswordAction`, `signUpAction`, `acceptInvitationAction` usam os guardas

## Fase 3 — US4, US5 Better Auth

- [x] T009 Teste: `authErrorCode` reconhece erro de outra cópia do módulo (`src/infra/auth/auth-errors.test.ts`)
- [x] T010 `auth-errors.ts` nas ações e em `auth-service.ts`
- [x] T011 Teste de integração do Better Auth: caminhos fechados 404, limite da rota no PostgreSQL vale entre duas instâncias, sessões revogadas ao redefinir, e-mail de redefinição em segundo plano (`tests/integration/access/better-auth-hardening.test.ts`)
- [x] T012 `auth.ts`: `rateLimit.customStorage`, `disabledPaths`, `revokeSessionsOnPasswordReset`, `backgroundTasks`; `server.ts` com `after()`

## Fase 4 — Acabamento

- [x] T013 `docs/sistema/` (ADR 0003 e segurança do login) e `docs/produto/` (regras de acesso)
- [x] T014 Checagens locais de `06-ci-cd.md` e revalidação com os scripts do relatório
- [ ] T015 PR da feature inteira para revisão do Ademir

## Revalidação (2026-12-09, `pnpm build && pnpm start`, 2 instâncias atrás do balanceador)

Mesmos cenários do relatório da validação, scripts em
`/mnt/project-files/validacao-login-forca-bruta/revalidacao-spec-023/`:

| Cenário | Antes | Depois |
|---|---|---|
| Login pela tela, 100 senhas erradas, mesmo IP | 100 recusas, nenhum limite | 1-10 recusa, 11-100 "Tente de novo em 5 minutos" |
| Login, mesmo e-mail, 100 IPs, 2 instâncias | 100 recusas | 1-10 recusa, 11-100 "Tente de novo em 15 minutos" |
| Esqueci a senha pela tela, mesmo IP | 100 e-mails para a vítima | 5 respostas, depois espera; 3 e-mails |
| Esqueci a senha, 100 IPs | 100 e-mails | 0 e-mails a mais (a vítima já tinha recebido 3 na hora) |
| Cadastro pela tela, mesmo IP | 100 restaurantes | 5, depois espera; senha curta não conta |
| Aceitar convite, token inventado | 100 sem limite | 20, depois espera |
| POST `/api/auth/sign-in/email`, `/sign-up/email`, `/request-password-reset`, `/reset-password` | abertos | 404 |
| Link de redefinição, mesmo IP, 2 instâncias | 3 por instância | 20 no total, depois 429 |
| Esqueci a senha com envio de 250 ms (Resend falsa) | 260 ms com conta × 9 ms sem | 9-16 ms nos dois |
| Senha errada depois de `/api/auth` ser a 1ª requisição | erro 500 | "E-mail ou senha incorretos." |

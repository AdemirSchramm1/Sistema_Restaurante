# Plano: 023 — Proteção do login contra força bruta

## Desenho

```text
app/(auth)/… telas ──► src/actions/auth.ts, access.ts ──► src/application/access/attempt-guard.ts
                                                            │  (regras de FR-001, chaves, mensagem)
                                                            ▼
                                              porta AttemptLimiter (application/ports.ts)
                                                            ▼
                         src/infra/rate-limit/pg-attempt-limiter.ts ──► tabela rate_limits
                                                            ▲
app/api/auth/[...all] ──► Better Auth rateLimit.customStorage ┘ (chave "auth:IP|caminho")
```

- **Domínio** (`src/domain/access/attempt-limits.ts`): as regras de FR-001 como dados, a montagem das
  chaves (e-mail normalizado, IP ou `desconhecido`) e os minutos de espera da mensagem. Puro.
- **Aplicação** (`src/application/access/attempt-guard.ts`): `guardSignIn`, `guardPasswordResetRequest`,
  `guardPasswordReset`, `guardSignUp`, `guardInvitationAccept`. Recebem a ação real como função e
  decidem contar, devolver a vez ou recusar. Código novo `TOO_MANY_ATTEMPTS` com `retryAfterSeconds`.
- **Infra** (`src/infra/rate-limit/pg-attempt-limiter.ts`): `consume` atômico num só
  `INSERT … ON CONFLICT DO UPDATE … RETURNING`; `release` (devolve uma vez, sem passar de zero) e
  `reset` (apaga a chave). Hora vem do `Clock` (testes controlam a janela). Linha nova ou janela
  reiniciada apaga as linhas vencidas há mais de 1 dia.
- **Better Auth**: `rateLimit: { enabled: true, customStorage }` usa o mesmo limitador;
  `disabledPaths` fecha os POST que o app não usa; `revokeSessionsOnPasswordReset: true`;
  `advanced.backgroundTasks.handler` recebe o `after()` do Next (só no servidor; nos testes, uma
  função que guarda a promessa).
- **Erros**: `authErrorCode(e)` em `src/infra/auth/auth-errors.ts` usa `isAPIError` de
  `better-auth/api`.

## Por que contar antes e devolver depois

Contar só a falha depois da tentativa deixa passar rajadas paralelas (todas leem "livre" antes de
qualquer falha gravar). Por isso o login conta **antes** (atômico) e, se a senha estiver certa,
devolve a vez do IP e apaga a contagem do e-mail. O efeito é "só falha conta", sem a brecha.

## Migração

`0022_rate_limits.sql`: tabela `rate_limits (key text pk, window_started_at timestamptz,
count integer)`, índice em `window_started_at` e `GRANT SELECT, INSERT, UPDATE, DELETE` para
`app_user`. Sem RLS: é global, como `users` e `sessions`. Só cria tabela; roda antes do deploy sem
quebrar a versão anterior.

## Custo

Login: 2 consultas a mais (contar IP e e-mail) e 1 no sucesso. `/api/auth/*`: 1 consulta a mais por
requisição. Todas por chave primária.

## Complexity Tracking

Nenhuma violação da constituição.

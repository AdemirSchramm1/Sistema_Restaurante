# ADR 0003 — Autenticação: Better Auth, papéis no domínio

- **Status**: aceito · **Data**: 2026-10-31 · **Feature**: [001](../../../specs/001-cadastros-base/research.md#r3-autenticação-convites-e-recuperação-de-senha)
- **Contexto**: e-mail e senha, recuperação de senha, convite de equipe e papéis múltiplos por
  usuário (spec 001, FR-002/FR-003), testáveis com o banco do container.
- **Decisão**: Better Auth (e-mail/senha, sessão em cookie, tabelas no nosso banco via Drizzle).
  Restaurante, vínculo e papéis são tabelas do domínio (`memberships`, `membership_roles`,
  `invitations`); a matriz de permissões é função pura. E-mail por porta `Mailer` (Resend em
  produção, memória nos testes).
- **Consequências**: sem serviço externo de identidade; login social/SSO fica para depois.
  Alternativas: Auth.js, Clerk, Supabase Auth.
- **Atualização (spec 023, 2026-12-09)**: limites de tentativas com contagem no PostgreSQL (tabela
  `rate_limits`), nas telas e na rota `/api/auth/*`; POST que o app usa só pelas telas fechados na
  rota; `revokeSessionsOnPasswordReset` ligado; e-mail de redefinição depois da resposta. Detalhes em
  [arquitetura, limites de tentativas](../00-arquitetura.md#limites-de-tentativas-spec-023).
- **Atualização (renovação da sessão, 2026-12-25)**: a sessão da equipe vale 7 dias e, no primeiro
  uso depois de 1 dia, ganha mais 7 (`SESSION_EXPIRES_IN_SECONDS` e `SESSION_UPDATE_AGE_SECONDS` em
  `src/infra/auth/auth.ts`): um `update sessions` por dia por sessão, não por requisição. A renovação
  só acontece onde o cookie pode ser gravado junto: Server Action e a rota `/api/auth/get-session`,
  que o casco chama uma vez ao abrir a tela (`SessionRenewal`). A renderização da tela lê a sessão com
  `disableRefresh` (`currentSession`): o Next não grava cookie ali, e antes disso o banco ganhava mais
  7 dias e o cookie ficava com a data do login, então quem usava todo dia saía no 7º dia. A
  `/get-session` fica fora do limite de tentativas (o cookie é assinado: não há o que adivinhar).
  Testes: `tests/integration/access/session-renewal.test.ts` (uma vez por dia) e
  `tests/e2e/session-renewal.spec.ts` (banco e cookie do navegador renovados juntos).

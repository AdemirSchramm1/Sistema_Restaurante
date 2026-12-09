# Plano técnico: 025 — Confirmar o e-mail do dono no cadastro

**Spec**: [spec.md](spec.md) · **ADR**: [0008](../../docs/sistema/adr/0008-confirmacao-de-email.md) ·
**Data**: 2026-12-09

## Resumo

Ligar `requireEmailVerification` do Better Auth (1.7.14), mandar o e-mail de confirmação pelo nosso
caso de uso (não pelo `sendOnSignUp` do Better Auth), marcar como confirmado quem aceita convite ou
redefine a senha, e guardar cada e-mail de confirmação numa tabela só de inserção para o limite de 5
em 30 dias.

## Pesquisa e decisões (R1–R7)

- **R1 Chave global, convidado confirmado no aceite.** `requireEmailVerification` vale para todos.
  `acceptInvitation` chama `auth.markEmailVerified(userId)` antes de criar o vínculo; o login do
  convite (`acceptInvitationAction`) continua igual.
- **R2 Envio pelo caso de uso.** `emailVerification.sendOnSignUp: false`: sem isso o Better Auth
  mandaria e-mail também para o convidado (o aceite usa `signUpEmail`). `signUpRestaurant` pede o
  envio depois de gravar o restaurante (`auth.sendEmailConfirmation`, que chama o
  `sendVerificationEmail` do Better Auth). Falha do envio não desfaz o cadastro: fica no log e a tela
  oferece **Reenviar**.
- **R3 E-mail repetido.** Com a chave ligada, `signUpEmail` responde "sucesso" com um usuário
  inventado para e-mail já cadastrado. `betterAuthService.createUser` confere se o id devolvido existe
  em `users`; se não, devolve `EMAIL_IN_USE`, como hoje (o cadastro já dizia isso antes da 025).
- **R4 Limite.** Tabela `email_sends (id, email, kind, sent_at)`, global (sem restaurante: o
  e-mail vem antes do login), só `SELECT, INSERT` para `app_user`. `tryRecord` roda numa transação
  com `pg_advisory_xact_lock(hashtext(email))`, conta os envios desde `now - 30 dias` e só insere se
  a conta for menor que 5. O callback `sendVerificationEmail` do Better Auth passa sempre por ele: o
  envio do cadastro, do botão e da tentativa de login (`sendOnSignIn`). A tela pergunta a conta antes
  (`count`) para dar a mensagem do limite. Constantes e a janela no domínio
  (`src/domain/access/email-confirmation.ts`).
  Por que não a tabela `rate_limits` da 023: ela mede tentativas numa janela fixa curta, que zera; aqui
  é um registro de e-mails enviados por endereço numa janela corrida de 30 dias, só de inserção.
- **R4b Com a 023.** Na tela Entrar, a senha certa com e-mail sem confirmar não conta como senha errada
  no `guardSignIn`. O caminho HTTP `/send-verification-email` fica fechado (`DISABLED_AUTH_PATHS`): o
  Reenviar é só pela tela. `/verify-email` (o link) continua aberto, sob o limite da rota /api/auth.
- **R5 Link.** `${BETTER_AUTH_URL}/api/auth/verify-email?token=…&callbackURL=/confirmar-email`; JWT
  de 24 h (`expiresIn`); `autoSignInAfterVerification`. Erro volta como `?error=` e a página
  `/confirmar-email` mostra a mensagem; com sessão, segue para `/`.
- **R6 Senha redefinida confirma.** `onPasswordReset` marca `emailVerified`.
- **R7 Migração.** `0024_email_confirmation.sql` (depois da `0022_rate_limits` da 023; a 0023 ficou
  combinada com a spec 024): cria `email_sends` e marca `email_verified = true` em todos os usuários que já
  existem. Ordem: aplicar antes de publicar o código novo; sem ela, ninguém antigo entra.

## Testes

- Unidade: janela e limite (domínio); texto do e-mail; mensagens de erro.
- Integração (Postgres real): cadastro sem sessão e com e-mail enviado; e-mail repetido; login
  recusado sem confirmar e com reenvio; link confirma e cria sessão; convite e redefinição confirmam;
  6º envio bloqueado; 10 pedidos simultâneos gravam no máximo 5.
- Ponta a ponta: helper `signUp` passa a abrir o link do `FileMailer`; teste do fluxo "Confira seu
  e-mail" → link → estoque, e do limite pelo botão.
- Seed das telas (`seed-menu.mts`) e scripts de medição: usuários criados pelo caso de uso são
  marcados como confirmados (atalho de teste, como o `addMember`).

# Tarefas: 025 — Confirmar o e-mail do dono no cadastro

Ordem: cada tarefa de código começa por um teste vermelho.

## Fase 1 — US3 Limite (domínio e banco)

- [x] T001 [US3] Teste: janela de 30 dias e limite de 5 (`src/domain/access/email-confirmation.test.ts`)
- [x] T002 [US3] `src/domain/access/email-confirmation.ts`
- [x] T003 [US3] Teste de integração: `emailSends.tryRecord` grava até 5 por endereço em 30 dias, inclusive com pedidos simultâneos; `count` (`tests/integration/access/email-sends.test.ts`)
- [x] T004 [US3] Migração `0024_email_confirmation.sql`, schema e `emailSendLog`

## Fase 2 — US1 Cadastro confirma o e-mail

- [x] T005 [US1] Teste de integração: cadastro não cria sessão e manda o link; e-mail repetido dá `EMAIL_IN_USE`; login sem confirmar é recusado e reenvia; o link confirma e entra (`tests/integration/access/email-confirmation.test.ts`)
- [x] T006 [US1] `auth.ts` (`requireEmailVerification`, `emailVerification`), `auth-service.ts`, `signUpRestaurant`, texto do e-mail
- [x] T007 [US3] Teste: `resendEmailConfirmation` recusa com `EMAIL_CONFIRMATION_LIMIT` no 6º
- [x] T008 [US3] `resend-email-confirmation.ts` e mensagem
- [x] T009 [US1] Telas: "Confira seu e-mail" no cadastro, `/confirmar-email`, mensagem na tela Entrar

## Fase 3 — US2 Equipe

- [x] T010 [US2] Teste: aceitar convite e redefinir senha deixam o e-mail confirmado
- [x] T011 [US2] `acceptInvitation` e `onPasswordReset`

## Fase 4 — Acabamento

- [x] T012 Ponta a ponta: helper `signUp` pelo link; fluxo novo e limite (`tests/e2e/email-confirmation.spec.ts`)
- [x] T013 Seed das telas e scripts de medição marcam o gerente como confirmado
- [x] T014 `docs/`: ADR 0008, `09-controles-e-permissoes.md`, glossário
- [ ] T015 Checagens locais de `06-ci-cd.md` e PR da feature inteira

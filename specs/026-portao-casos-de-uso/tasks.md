# Tarefas: 026 — Portão de cobertura dos casos de uso e do SQL

Ordem: cada tarefa de código começa por um teste vermelho.

## Fase 1 — US1 caixa

- [x] T001 Teste: caixa rebaixada não conta, não vê o fechamento e não fecha (`tests/integration/cash/close.test.ts`); vermelho com as checagens de `cash.operate` tiradas

## Fase 2 — US2 equipe e convites

- [x] T002 Testes de recusa, trava otimista e validação (`tests/integration/access/members.test.ts`, `invitations.test.ts`)
- [x] T003 Testes de corrida e compensação do aceite e do cadastro (`invitations.test.ts`, `tests/integration/sign-up-restaurant.test.ts`, helper `access/faults.ts`)
- [x] T004 Testes da base: casco sem restaurante, `isStampedScreen`, `isUniqueViolation`
- [x] T005 Tirar `members.get` e `isActiveMember` (código morto)
- [x] T005a Corrigir FR-005: `createUser` devolve `EMAIL_IN_USE` quando perde a corrida do índice único (`src/infra/auth/auth-service.ts`); os testes de corrida do T003 ficaram vermelhos antes

## Fase 3 — US3 portão

- [x] T006 Teste: todo arquivo de application e repositórios em algum portão (`src/application/coverage-gates.test.ts`)
- [x] T007 Portão `access`, script `test:access`, `exception-review-repository` no portão `audit`, parte `acesso` na CI

## Fase 4 — Acabamento

- [x] T008 `docs/sistema/01-tdd.md` e `06-ci-cd.md`
- [x] T009 Checagens locais de `06-ci-cd.md`
- [ ] T010 PR da feature inteira para revisão do Ademir

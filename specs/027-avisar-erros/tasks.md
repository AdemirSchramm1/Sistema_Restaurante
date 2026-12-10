# Tarefas: 027 — Avisar quando o sistema der erro

Ordem: cada tarefa de código começa por um teste vermelho.

## Fase 1 — US3 Limpeza (domínio)

- [x] T001 [US3] Teste: `scrubPath` e `scrubText` (`src/domain/monitoring/scrub.test.ts`)
- [x] T002 [US3] `src/domain/monitoring/scrub.ts`

## Fase 2 — US1 Servidor

- [x] T003 [US1] Teste: `scrubEvent` e repórteres (`src/infra/monitoring/*.test.ts`)
- [x] T004 [US1] `src/infra/monitoring/` (Sentry, arquivo, console) e `instrumentation.ts`
- [x] T005 [US1] Teste de integração: restaurante do erro pela sessão, pelo tablet e pelo celular (`tests/integration/monitoring/error-scope.test.ts`)
- [x] T006 [US1] `src/application/monitoring/error-scope.ts` e `onRequestError`

## Fase 3 — US2 Navegador

- [x] T007 [US2] Teste: ouvinte do navegador (`src/lib/error-beacon.test.ts`)
- [x] T008 [US2] `src/lib/error-beacon.ts` e `instrumentation-client.ts`
- [x] T009 [US2] Teste de integração: `/api/erros` valida, limita por IP e repassa limpo
- [x] T010 [US2] `app/api/erros/route.ts` e `src/application/monitoring/client-error.ts`

## Fase 4 — US5 Erro de teste

- [x] T011 [US5] Teste: `triggerTestError` lança para o gerente e recusa outro papel
- [x] T012 [US5] Permissão, caso de uso, ação e tela `/equipe/monitoramento`

## Fase 5 — Acabamento

- [x] T013 Ponta a ponta: erro no navegador chega ao repórter; botão de teste
- [x] T014 Peso do JS das telas do salão, antes e depois (plano, seção 6)
- [x] T015 `docs/`: ADR 0009, `09-monitoramento-de-erros.md`, arquitetura, `.env.example`
- [ ] T016 Checagens locais de `06-ci-cd.md` e PR da feature inteira

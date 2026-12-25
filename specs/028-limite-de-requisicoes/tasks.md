# Tarefas: 028 — Limite de requisições

Ordem: cada tarefa de código começa por um teste vermelho.

## Fase 0 — Antes

- [x] T001 Medir as leituras (mesa, comanda, tablet) com o banco a 5 ms no código da `main` (`scripts/perf/scan-latency.mjs`) e contar as idas ao banco (7, 7, 5; envio 22)
- [x] T002 Teste vermelho: 20 envios paralelos do mesmo acesso por duas instâncias gravam 10 pedidos (gravavam 18 a 20)

## Fase 1 — Base

- [x] T003 Teste: limites, chaves (hash do código, IP, sem IP só o código) (`src/domain/ordering/scan-limits.test.ts`) e `verdictOf` (`src/domain/access/attempt-limits.test.ts`)
- [x] T004 `src/domain/ordering/scan-limits.ts`, `verdictOf`
- [x] T005 Teste de integração do `consumeAll`: uma ida, várias chaves, janela mais longa, rajada em duas instâncias com chaves em ordens diferentes, limpeza que não apaga a chave contada; `consume` em uma ida também na primeira da janela (`tests/integration/access/attempt-limiter.test.ts`)
- [x] T006 `AttemptLimiter.consumeAll` e a consulta única em `pg-attempt-limiter.ts`
- [x] T007 Teste: IP do `X-Forwarded-For` (`src/actions/_client-ip.test.ts`)
- [x] T008 `src/actions/_client-ip.ts` nas rotas, em `_session.ts` e em `_errors.ts`

## Fase 2 — US1, US2 leituras

- [x] T009 Testes de integração: comanda com duas instâncias, hora que acaba, Trocar QR code, recusa sem efeito, acesso aberto mantido, chave com hash, IP com duas instâncias, sem IP, mesa, tablet, respostas 429, idas ao banco (`tests/integration/ordering/menu-access-limits.test.ts`)
- [x] T010 `countScan` e `keepOpenAccess` em `openCardAccess`, `openMenuAccess`, `bindTablet`; `SCAN_LIMIT`, `TABLET_LINK_LIMIT` e mensagens; `limitPage` (429 + `Retry-After`)
- [x] T011 `tablet-bind.test.ts`: as 20 rodadas de dois aparelhos passam a ser uma por hora (40 ligações na mesma hora passam do limite)

## Fase 3 — US3 pedidos por acesso

- [x] T012 Trava consultiva na leitura do acesso do envio (`loadAccess(..., { lockOrders: true })`); T002 verde

## Fase 4 — US4 acesso com duas instâncias

- [x] T013 Testes: login, esqueci a senha, cadastro e convite com duas instâncias em paralelo (`tests/integration/access/limits-instances.test.ts`; já verdes pela 023)

## Fase 5 — Carga, medição e docs

- [x] T014 `scripts/perf/carga.mjs`: todos os aparelhos e a equipe no mesmo IP (`IP_DO_SALAO`) e releitura do QR code no meio do turno
- [x] T015 Medir depois (`scan-latency.mjs`) e registrar em `research.md` e `docs/sistema/04-desempenho.md`
- [x] T016 ADR 0010; `docs/produto/pedidos/02`, `09`, `10`; `08-deploy.md`; arquitetura e glossário

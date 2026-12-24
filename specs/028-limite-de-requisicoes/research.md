# Pesquisa: 028 — Limite de requisições

## 1. O que a 023 já fazia

`src/application/access/attempt-guard.ts` (telas) e `rateLimit.customStorage` em
`src/infra/auth/auth.ts` (rota `/api/auth/*`) contam na tabela `rate_limits`, no PostgreSQL. Por isso
já valiam entre instâncias. Faltava o teste com duas instâncias de verdade (dois pools e dois
`betterAuth`, em paralelo): `tests/integration/access/limits-instances.test.ts`, verde sem mudar
código.

## 2. Corrida nos 10 pedidos por acesso

O envio contava os pedidos do acesso (`countForAccess`) e gravava, sem trava. Teste vermelho (20
envios em paralelo do mesmo acesso, duas instâncias): gravou 18, 19 e 20 pedidos em três rodadas.
`FOR UPDATE` na linha do acesso resolveria, mas fechar a conta e trocar o modo atualizam
`menu_accesses` com a conta travada, e o envio trava a conta depois do acesso: ordem oposta, risco de
ciclo. A trava consultiva só é pedida pelos envios. Ela vai na leitura do acesso que já existia; a
contagem, na consulta seguinte, já vê o pedido de quem soltou a trava (READ COMMITTED).

## 3. Custo (SC-001)

Idas ao banco (teste `custo do limite`): comanda e mesa 7 → 8, tablet 5 → 6, envio 22 → 22.

A consulta (`EXPLAIN ANALYZE`, banco local): `rate_limits_pkey` no conflito e
`rate_limits_window_started_at` na limpeza; execução 0,3 ms, planejamento 0,4 ms.

Tempo inteiro da leitura (`scripts/perf/scan-latency.mjs`, app de produção, banco a 5 ms de ida e
volta por `latency-proxy.mjs`, 120 leituras de cada, um IP por leitura). Os dois builds foram
alternados duas vezes na mesma máquina, parada:

| Rota | Antes (mediana / p95) | Depois (mediana / p95) | Diferença da mediana |
|---|---|---|---|
| QR code da mesa | 45 / 49 · 46 / 51 ms | 52 / 57 · 53 / 59 ms | +7 ms |
| QR code da comanda | 45 / 47 · 45 / 49 ms | 51 / 53 · 51 / 55 ms | +6 ms |
| Link do tablet | 28 / 34 · 29 / 34 ms | 34 / 40 · 35 / 41 ms | +6 ms |

A diferença é uma ida (5 ms) e a consulta (~1 ms, com o planejamento).

## 4. Carga real com o salão num IP só (SC-002)

`node scripts/perf/carga.mjs ambos 8 48 5`, todos os aparelhos e a equipe com o mesmo
`X-Forwarded-For` (`IP_DO_SALAO`), e cada celular sem navegador relendo o QR code no meio do turno
(48 releituras por modo):

| Build | Modo | Pedidos | Envio p50 / p95 | Até a cozinha p50 / p95 | Conferência |
|---|---|---|---|---|---|
| antes | mesa | 350 | 86 / 873 ms | 572 / 1857 ms | tudo confere |
| antes | comanda | 350 | 104 / 908 ms | 548 / 1193 ms | tudo confere |
| depois | mesa | 350 | 94 / 803 ms | 585 / 2291 ms | tudo confere |
| depois | comanda | 350 | 71 / 771 ms | 565 / 2077 ms | tudo confere |

Nenhuma leitura recusada. No modo comanda, a chave `scanByIp:` chegou a 116 no primeiro minuto (as
68 primeiras leituras e as 48 releituras, a noite inteira espremida em 4 minutos). Com o primeiro
número proposto (60, depois 120), essa carga seria barrada; o limite ficou em 240, o dobro. O envio
não piorou com a trava (o p95 alto nas duas colunas é a máquina de 4 núcleos com 8 Chromium). A
versão curta (`--curta`, a da CI) passou com 44 pedidos por modo e 12 releituras.

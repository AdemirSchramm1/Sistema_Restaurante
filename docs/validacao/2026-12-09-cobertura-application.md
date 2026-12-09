# Cobertura e mutação de `src/application` e `src/infra/db` (medição, 2026-12-09)

Base: `main` 82c04cd (merge do PR #71). Tudo rodou numa cópia local (`/tmp/med`), com flags na linha de
comando e arquivos de configuração só da cópia. Nada mudou no repositório e nenhum PR foi aberto.
Máquina: contêiner de nuvem com 4 núcleos e 15 GB, Postgres 17 no Docker.

## 0. Correção de premissa (com evidência)

A pergunta parte de que os casos de uso e os repositórios SQL não têm medida. **Isso vale só para uma
parte deles.** O `vitest.config.mts` tem 8 portões de 100% (linhas, desvios, funções) que somam unidade e
integração, e cada um já inclui `src/application/<pasta>/**` e o repositório da pasta:
`menuCoverage` (linha 12), `cashCoverage` (35), `staffCoverage` (54), `billingCoverage` (86),
`stockCoverage` (93), `ordersCoverage` (100), `auditCoverage` (111) e `comandasCoverage` (124). Eles rodam
na CI como partes do job `integracao` (`.github/workflows/ci.yml`, linhas 109-132).

O que **não** está em portão nenhum (cruzei cada arquivo com os `include`, script `gates.mjs`):

- `src/application/access/*` (convite, aceite, membros, permissões, cadastro do restaurante)
- `src/application/{shell,screen-stamp,shared,context}.ts`
- `src/infra/db/repositories/{access-repositories,exception-review-repository,screen-stamp-repository,shell-repository,util}.ts`
- `src/infra/db/{db,client,migrate,public-ordering,menu-backfill}.ts` e `src/infra/db/schema/*`

O teste de mutação (`stryker.config.json`) só muta `src/domain/**`, como a pergunta diz.

## 1. Cobertura v8 dos testes de integração

Comando (só integração, 132 arquivos, 797 testes, 6 min 27 s, todos verdes):

```
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres \
vitest run --project integration --coverage.enabled --coverage.provider=v8 \
  --coverage.include='src/application/**/*.ts' --coverage.include='src/infra/db/**/*.ts' \
  --coverage.exclude='**/*.test.ts' --coverage.exclude='src/infra/db/migrations/**' \
  --coverage.reporter=json-summary --coverage.reporter=json --coverage.reporter=text --coverage.reporter=html
```

### Por camada

| Camada | Linhas | Desvios | Funções |
|---|---|---|---|
| application, casos de uso fora de `access` | 100,0% (2112/2113) | 99,8% (1622/1625) | 99,8% (570/571) |
| application/access | 88,7% (118/133) | 69,6% (64/92) | 81,5% (22/27) |
| application, `*-input.ts` (cobertos pela unidade, não pela integração) | 12,3% (30/244) | 5,6% (14/250) | 21,3% (10/47) |
| infra/db/repositories | 99,3% (842/848) | 98,2% (443/451) | 99,1% (452/456) |
| infra/db/schema (só `references(() => …)` do Drizzle) | 64,5% (107/166) | — | 40,4% (40/99) |
| infra/db, resto (`db`, `client`, `migrate`, …) | 88,0% (44/50) | 80,0% (12/15) | 100% (12/12) |
| **Total medido** | 91,5% (3253/3554) | 88,6% (2155/2433) | 91,3% (1106/1212) |

A tabela completa por arquivo, com a coluna "portão que já mede", está em
[tabela-por-arquivo.md](2026-12-09-cobertura-application-por-arquivo.md). O HTML do v8 está em `cov-integ/index.html`.

### Arquivos abaixo de 100% (fora `*-input.ts` e `schema`)

| Arquivo | Linhas | Desvios | Funções | O que não roda |
|---|---|---|---|---|
| application/access/accept-invitation.ts | 82,4% | 54,5% | 66,7% | `peekInvitation` inteira (28-33); convite some no meio (17); nome ou senha fracos (43, 44); `createUser` falha (50); `setStatus` perde a corrida (62); compensação `deleteUser` (78, 81-82) |
| application/access/members.ts | 86,5% | 71,4% | 72,7% | `listPendingInvitations` inteira (14-22); `listMembers` sem permissão (10); papéis inválidos (36); `setMemberActive` sem permissão (69) e `STALE_RECORD` (76-77); troca sem mudança, sem auditoria (47, 78) |
| infra/db/repositories/access-repositories.ts | 88,4% | 56,3% | 84,6% | `members.get` (110) e `isActiveMember` (131) nunca são chamados por nenhum código (grep em `src` e `app`): código morto; `invitations.listPending` (173); lista vazia (64) |
| application/access/revoke-invitation.ts | 88,9% | 62,5% | 100% | sem permissão (12); convite não pendente (15); `STALE_RECORD` (17) |
| application/access/sign-up-restaurant.ts | 91,3% | 75,0% | 100% | nome inválido (19, 20); compensação quando a transação falha (58, 61-62) |
| application/access/invite-member.ts | 96,0% | 77,8% | 100% | e-mail inválido (18); papéis inválidos (20); `EMAIL_IN_USE` (27); restaurante sem nome (55) |
| infra/db/migrate.ts | 84,6% | 75,0% | 100% | caminho do `lock_timeout` (23, 32) |
| infra/db/client.ts | 0% | 0% | 100% | `server-only` com `DATABASE_URL`; não é carregável no teste |
| application/screen-stamp.ts | 93,8% | 100% | 66,7% | `isStampedScreen` (13) |
| application/shell.ts | 100% | 87,5% | 100% | restaurante não encontrado (38) |
| infra/db/repositories/shell-repository.ts | 100% | 90,0% | 100% | linha ausente (35) |
| infra/db/repositories/util.ts | 95,2% | 100% | 100% | erro sem código pg em 4 níveis (31) |
| application/ordering/menu-access.ts | 100% | 99,2% | 100% | acesso sem mesa nem comanda (161), que o banco já impede |
| application/ordering/menu.ts | 100% | 97,2% | 100% | produto indisponível ou sem preço (82) |

RLS: o v8 não mede SQL. Conferi no banco migrado: as 38 tabelas com dados do restaurante têm RLS ligado e
1 política cada, todas `restaurant_id = app_current_restaurant()` com o mesmo `WITH CHECK` (37 tabelas)
ou `id = app_current_restaurant()` (`restaurants`). `tests/integration/rls.test.ts` confere isso para toda
tabela com `restaurant_id`. Ressalva: o teste de leitura cruzada só garante que existem linhas de B em
`item_groups`; nas outras tabelas B pode não ter linha e a checagem passa sem provar nada. O
`access/cross-tenant.test.ts` cobre o cruzamento por id.

## 2. Caminhos críticos sem teste, em ordem de risco

1. **Fechar e contar o caixa sem o papel de caixa** (dinheiro + permissão), `cash/closing.ts` linhas 62,
   102 e 140. Tirei as três checagens `authorize(..., "cash.operate", ...)` na cópia e a **suíte inteira
   de integração passou: 797 de 797** (`mutante-sem-cash-operate-suite-inteira.txt`). O cenário real: Ana
   abre o turno como caixa, o gerente tira o papel CASHIER dela; como `mayClose` aceita quem abriu o turno,
   sem essa checagem ela ainda conta e fecha. Com o teste descartável `caixa-rebaixado.test.ts`, o código
   atual devolve `FORBIDDEN` (passa) e o código sem a checagem devolve `OK` (falha,
   `mutante-rebaixado.txt`). O app está certo hoje; falta o teste que o protege.
2. **Permissões da equipe sem teste de recusa**: `setMemberActive` sem permissão (members.ts 69),
   `listMembers` sem permissão (10), `revokeInvitation` sem permissão (12). Nada prova que um não gerente
   não desativa um membro ou não revoga um convite.
3. **Concorrência na equipe e nos convites**: `STALE_RECORD` de `setMemberActive` (76) e de
   `revokeInvitation` (17) nunca rodam; aceite que perde a corrida (`setStatus` falso, accept-invitation 62)
   e a compensação que apaga o login criado (78, 81-82) nunca rodam. Nenhum teste de `access` usa
   `Promise.all` (os de cash, billing, comandas e ordering usam). Risco: login órfão ou vínculo duplicado
   se a compensação estiver errada.
4. **Cadastro do restaurante que falha no meio**: compensação de `signUpRestaurant` (58, 61-62) sem teste.
5. **Auditoria do dinheiro sem conteúdo conferido**: o Stryker trocou `changes` da contagem do caixa
   (closing.ts 119) e da retirada de lançamento (entries.ts 120) por `{}` e nenhum teste falhou. O
   registro existe, o que ele grava não é conferido.
6. **Conta da mesa, `canClose`** (billing/tabs.ts 137, 169): com todos os testes de integração, trocar
   `canClose` por `false` sobrevive; nenhum teste confere `canClose: true` numa conta aberta e pronta. É o
   que liga o botão Fechar conta. `closeTab` confere de novo no servidor, então o risco é de tela.
7. **Detalhes de erro sem conferência**: valores de `PAYMENT_EXCEEDS_REMAINING` ao tirar a taxa
   (tabs.ts 250) e o campo de `VALIDATION` em `addCashEntry` (entries.ts 38, 39).
8. **Código morto**: `members.get` e `isActiveMember` (access-repositories.ts 110, 131).

Pagamento, fechamento de conta, baixa e estorno de estoque, comanda e troca de modo estão com 100% de
linhas e desvios na integração e já sob portões de 100% (`test:billing`, `test:cash`, `test:stock`,
`test:comandas`, `test:orders`). Os furos 1, 5 e 6 só aparecem com mutação: cobertura de 100% não pegou.

## 3. Stryker em `billing` e `cash` com testes de integração

Configuração só da cópia: `stryker.app*.config.json` + `vitest.stryker-*.config.mts` (integração,
`fileParallelism: false`), `coverageAnalysis: perTest`, `concurrency: 3`. Cada processo usa um banco
próprio: `global-setup.ts` da cópia põe `_w<N>` no nome a partir de `STRYKER_MUTATOR_WORKER`, senão os três
derrubam o mesmo `restaurante_test`.

| Amostra | Arquivos | Testes | Mutantes | Tempo total | Rodada inicial | Nota | Mortos / sobreviventes / sem cobertura |
|---|---|---|---|---|---|---|---|
| 1 | cash/closing.ts, billing/payments.ts | integração de billing e cash | 198 | 10 min 47 s | 1 min 43 s | **96,46%** (payments 100%, closing 93,75%) | 191 / 6 / 1 |
| 2 | billing/tabs.ts, cash/entries.ts | integração de billing e cash | 338 | 12 min 8 s | 1 min 45 s | **88,17%** (tabs 85,12%, entries 95,83%) | 298 / 23 / 17 |
| 3 | billing/tabs.ts | **toda** a integração | 242 | 12 min 12 s | 3 min 9 s | **97,11%** | 235 / 7 / 0 |

A amostra 3 mostra que restringir os testes a billing e cash subestima: 12 dos 19 sobreviventes e os 17
sem cobertura de `tabs.ts` eram mortos por testes de `comandas`. Dos sobreviventes da amostra 3 e da 1,
`tabs.ts` 247 e `entries.ts` 50 parecem equivalentes (o resultado não muda); os outros estão na lista acima.

Custo medido: cerca de **2,2 s por mutante** depois da rodada inicial, com 3 processos em 4 núcleos, e
0,65 a 0,70 mutante por linha de código. `src/application` tem 6.414 linhas de código fora `ports.ts` e
`*-input.ts`, então a estimativa é de **~4.300 mutantes, ~2 h 40 min** de mutação numa máquina de 4
núcleos, mais ~3 min de rodada inicial por processo. O runner padrão do GitHub para repositório público
tem 4 vCPU e 16 GB, igual a esta máquina.

## 4. Proposta de régua

Referência de tempo da CI hoje (run 48189794804, último verde da `main`): o job mais longo leva 5,3 min
(`integracao (cardapio)`); `integracao (auditoria)` leva 1,0 min; `mutacao (resto)` 2,5 min.

**Portão de cobertura por camada** (somando unidade e integração, como os 8 que já existem):

| Camada | Régua | Situação hoje | O que falta |
|---|---|---|---|
| `src/domain` | manter 95/90/95 no `test:unit` + mutação 100% no PR | ok | nada |
| `src/application` (casos de uso) | **100 / 100 / 100** | 100% fora de `access`; `access` 88,7 / 69,6 / 81,5 | ~10 testes de integração para `access` (itens 2 a 4) + `shell` e `screen-stamp` |
| `src/application/**/*-input.ts` | manter 90/80 no `test:unit` | ok | nada |
| `src/infra/db/repositories` | **100 / 100 / 100** | 99,3 / 98,2 / 99,1 | apagar ou usar `members.get` e `isActiveMember`; testar `listPending` |
| `src/infra/db/schema`, `client.ts` | fora da régua | — | o v8 só vê lambdas do Drizzle e um módulo `server-only` |
| `src/infra/db/{db,migrate,public-ordering}.ts` | 100 / 100 / 100 com um teste do `lock_timeout` | 88 / 80 / 100 | 1 teste |

Como fazer, em 2 peças:

1. Um portão novo `test:access` (mesmo formato do `gate()`), com `src/application/access/**`,
   `src/application/{shell,screen-stamp,shared}.ts` e os 5 repositórios sem portão. Custo estimado: um job
   de ~1 min em paralelo, como `integracao (auditoria)`. Tempo de parede da CI: **+0 min** (fica abaixo de
   5,3 min).
2. Uma checagem de segundos (teste de unidade ou script) que falha se um arquivo de `src/application` ou de
   `src/infra/db/repositories` não casa com nenhum portão. Foi assim que `access` ficou de fora; o job
   `mutacao (resto)` já usa a mesma ideia para pasta nova do domínio.

**Mutação de `application`: vale, à noite, não no PR.** Ela achou o furo 1, que a cobertura de 100% não
acha. No PR ela custaria ~2 h 40 min de máquina por rodada.

- Agenda: `schedule` diário, matriz de 6 partes por pasta (billing, cash, inventory, ordering, menu,
  resto = suppliers + audit + access + raiz), cada uma com toda a integração. Estimativa: ~30 a 45 min por
  parte, 6 runners em paralelo, sem custo no PR (repositório público, minutos do GitHub Actions grátis).
- `--incremental` com o arquivo guardado no `actions/cache`: nas noites sem mudança em `application`, só os
  mutantes de código alterado rodam de novo, o que deve cair para alguns minutos.
- Notas: `high: 95`, `low: 90`, `break: 90` no começo (as amostras deram 93,75% a 100% por arquivo com toda
  a integração). Os sobreviventes viram itens de correção; quando estiverem limpos, subir o `break` para 95.
  Não 100% de cara: há mutantes equivalentes (ex.: `tabs.ts` 247, `entries.ts` 50).
- Falha noturna abre aviso, não bloqueia PR. Isso respeita a regra de PR com 100% dos testes verdes.

## Arquivos desta medição

- `tabela-por-arquivo.md`: cobertura por arquivo com o portão que mede cada um
- `cov-integ/`: `coverage-summary.json`, `coverage-final.json`, HTML do v8
- `integ.log`: saída da integração com cobertura
- `gates.json`, `gates.mjs`, `unc.py`: cruzamento arquivo × portão e linhas não cobertas
- `stryker-amostra{1,2,3}.{json,html,log,time}` + `stryker.app*.config.json`, `vitest.stryker-*.config.mts`
- `caixa-rebaixado.test.ts`, `mutante-rebaixado.txt`, `mutante-diff.txt`,
  `mutante-sem-cash-operate-suite-inteira.txt`: prova do item 1
- `ci-jobs.tsv`: tempos dos jobs do run 48189794804

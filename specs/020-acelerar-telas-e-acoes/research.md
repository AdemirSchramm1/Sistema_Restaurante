# Pesquisa: diagnóstico de desempenho (020)

Medido em 2026-12-02, sem alterar código do app. Base: `main` em `9c36187` (PR #44).

**Ambiente.** `pnpm build && pnpm start` (Next.js 16.4.6), PostgreSQL 17 no Docker, restaurante de
exemplo Sabor da Serra (`pnpm db:seed` da branch `claude/project-thread-aqruai`, 28 dias, 1.053
pedidos, média de 14 itens de estoque por pedido, p90 24). Máquina de 4 núcleos com app, banco e
navegador juntos. Três apps iguais lado a lado: banco direto (~0,1 ms), banco a 5 ms de ida e volta e
banco a 20 ms (`scripts/perf/latency-proxy.mjs` com 2,5 ms e 10 ms por sentido). "CPU 4x" é o
Chromium com a CPU 4 vezes mais lenta, para imitar um tablet ou celular barato. Pedidos abertos
criados por clonagem de pedidos entregues (50, 300 e 1.000). Roteiros em
[`scripts/perf/`](../../scripts/perf/).

Termo usado aqui: **profundidade** = número de idas ao banco **em série** no caminho mais longo de um
carregamento. Medida como (1º byte a 20 ms − 1º byte local) ÷ 20. É o número que multiplica a
latência de produção, qualquer que seja ela.

---

## 1. Resumo

1. **Baixa de estoque no "Começar preparo"**: 7 consultas em série por item (14 itens em média), cerca de 100 idas numa transação. Medido: 0,8 a 1,3 s com o banco a 5 ms e 1,9 a 3,9 s a 20 ms, contra 0,2 a 0,3 s do "Pronto". Em lote: **−0,5 s a 5 ms e −1,8 s a 20 ms por clique (estimado)**.
2. **Região e pooler em produção (INCONCLUSIVO, sem deploy)**: as telas têm de 10 a 19 idas em série. Com Vercel nos EUA e Neon em São Paulo (~120 ms) seriam **1,2 a 2,3 s por tela (estimado)**. Na mesma região, 1 a 5 ms. Pode valer mais que todo o resto.
3. **Primeira mudança na tela**: hoje nada muda até a tela nova estar pronta: 250 a 430 ms ao navegar e 0,9 a 1,4 s no "Pronto" (20 ms, CPU 4x, medido). Com indicador de navegação e resposta otimista nos botões: **um quadro, menos de 50 ms (estimado)**.
4. Casco + sessão: −4 a −5 idas em toda carga, atualização e ação: **−20 a −25 ms a 5 ms, −80 a −100 ms a 20 ms (estimado pela contagem)**.

---

## 2. Hipóteses

Números de "consultas" são do log do PostgreSQL (`log_statement = all`), restaurante de exemplo,
gerente logado, 55 pedidos abertos.

### Medidas por tela (carregamento completo, 1º byte, mediana de 15)

| Tela | Consultas | Transações | 1º byte local | a 5 ms | a 20 ms | Profundidade |
|---|---|---|---|---|---|---|
| `/pedidos/cozinha` | 22 | 3 | 25 ms | 114 ms | 276 ms | 12,5 |
| `/pedidos/garcom` | 17 | 2 | 17 ms | 62 ms | 226 ms | 10,5 |
| `/pedidos/lancar` | 22 | 2 | 17 ms | 84 ms | 332 ms | 15,8 |
| `/pedidos/lancar/[mesa]` | 41 | 4 | 22 ms | 106 ms | 399 ms | 18,8 |
| `/caixa` | 28 | 4 | 17 ms | 61 ms | 224 ms | 10,4 |
| `/caixa/[id]` | 22 | 2 | 18 ms | 87 ms | 328 ms | 15,5 |
| `/estoque/itens` | 20 | 3 | 15 ms | 60 ms | 219 ms | 10,2 |

O piso de 10 idas de garçom, caixa e itens é o casco: 3 da sessão (sessão, usuário, membro) + 7 do
casco (`begin`, `set_config`, restaurante, Repor, saldo negativo, semanas de revisão, `commit`).

### Tabela

| # | Hipótese | Situação | Evidência | Ganho | Esforço | Risco | Regra de 04-desempenho afetada |
|---|---|---|---|---|---|---|---|
| 1 | Navegação sem retorno visível | **Confirmada** | Clique no menu → 1ª mudança = tela pronta (nada no meio): 64 a 143 ms a 5 ms; **248 a 426 ms** a 20 ms com CPU 4x. INP do clique 16 a 32 ms: o INP fica verde e não vê a espera. Navegação dentro de `(app)` não refaz o layout: itens → grupos fez 8 consultas, sem o casco (`navq.mjs`). | 1ª mudança em um quadro com `useLinkStatus` (estimado < 50 ms); com `loading.tsx` a tela muda quando o servidor começa a responder, antes das consultas da página (HIPÓTESE, medir na spec) | P (indicador) / M (`loading.tsx` por grupo) | `loading.tsx` não pode piscar na atualização automática (testar) | Regra 10: a pré-carga continua desligada. Revê só a premissa "as páginas são sem `loading.tsx`", porque o ganho agora vem do streaming, não da pré-carga |
| 2 | Sessão vai ao banco em toda tela e ação | **Confirmada, com correção do risco** | `getSession` faz 2 consultas em série (sessões, depois usuários) e `app_membership_for_user` mais uma: 3 idas antes de tudo, em toda carga, atualização e ação; numa ação são 6 (a ação e a nova renderização não dividem o `cache()`). `src/infra/auth/auth.ts:19-47` não configura `session`. O Better Auth 1.7 junta sessão e usuário numa consulta com `advanced.database.joins` (`internal-adapter.mjs:333`, `join: { user: true }`). | `joins`: −1 ida sem risco novo (HIPÓTESE: não consegui ligar no teste rápido, precisa das relações do Drizzle). `cookieCache`: −2 idas | P / P | **O risco citado na hipótese não existe**: papel e membro desativado vêm de `app_membership_for_user`, que continua rodando em todo pedido. O `cookieCache` só faz uma sessão encerrada valer até `maxAge` (sair do sistema no próprio aparelho apaga os dois cookies; o app não tem "encerrar sessões dos outros aparelhos") | Regra 1; e a decisão R3 da 012, que rejeitou `cookieCache`. `joins` não contradiz nada |
| 3 | Casco em série em toda tela | **Confirmada** | `src/application/shell.ts:27-37`: 4 leituras em série numa transação = 7 idas. É o caminho mais longo em garçom, caixa e itens (profundidade 10). Roda em toda carga, em toda atualização automática e em toda ação (`refresh()` e `revalidatePath` renderizam a árvore inteira). Não roda na navegação entre telas. | −3 idas (uma consulta só): −15 ms a 5 ms, −60 ms a 20 ms nas telas de piso 10 | P | Baixo | Regra 3 (fica mais forte: uma consulta, não só uma transação) |
| 4 | Atualização automática cara | **Confirmada em consultas; descartada em tamanho no volume real** | Cozinha, por atualização: **21 consultas** (sessão 3 + casco 7 + página 11), resposta de 51 kB (9 kB com gzip) com 55 pedidos, 197 kB com 305 e 613 kB (47 kB gzip) com 1.005. Servidor: 17 ms local / 103 ms a 5 ms com 55; 74 ms / 159 ms com 1.005. Navegador: uma tarefa longa de 61 ms só com 1.005. O casco é 1,5 kB da resposta: atualizar só a lista economiza consultas, não bytes. Cada atualização é uma execução de função. | (b) carimbo: atualização sem novidade cai de 21 para ~6 consultas e de 51 kB para < 1 kB (estimado). (a) sozinho: −7 consultas, mesma latência. (c) SSE: não recomendado agora (ver seção 4) | M | O "atrasado" da cozinha é calculado no servidor: com carimbo, precisa de uma atualização completa a cada 30 a 60 s ou do cálculo no cliente | Nova regra (carimbo antes de buscar) |
| 5 | `withTenantTx` com idas extras | **Confirmada** | `src/infra/db/db.ts:17-18`: `begin`, `set_config`, consultas, `commit`. 3 idas fixas por transação; 2 a 4 transações por tela (tabela acima), 9 a 12 consultas de 20 a 41 só de controle. No caminho mais longo pesa 3 idas por transação. | Juntar `begin` e `set_config` numa ida (consulta simples com o id do restaurante já validado como UUID): −1 ida por transação no caminho mais longo, −5 ms a 5 ms, −20 ms a 20 ms | M | Médio: sai da `db.transaction` do Drizzle; o teste de RLS entre restaurantes tem de continuar verde | ADR 0004 (atualizar a descrição) |
| 6 | Conexão em produção | **INCONCLUSIVA** | Sem deploy, sem Neon, sem `vercel.json`; `gh api .../deployments` = 0. O código cria `Pool({ max: 10 })` por processo (`db.ts:11-13`) sem `idleTimeoutMillis`. Localmente, processo novo: 665 ms até responder e 1ª tela 595 ms contra 285 ms depois (+310 ms com o banco a 20 ms, sem TLS e sem o Neon acordando). | Profundidade × latência: a 120 ms (regiões diferentes) cozinha ≈ 1,5 s e mesa do Lançar ≈ 2,3 s; na mesma região, 1 a 5 ms. Estimado | P (configurar) | Nenhum no código | Seção "O que pesa" (o "5 ms" vira premissa a conferir) |
| 7 | `revalidatePath(..., "layout")` invalida demais | **Descartada como custo; achado maior no lugar** | Sem cache de dados, invalidar outros caminhos não custa nada no servidor. O custo é a renderização da tela atual inteira na resposta da ação (sessão de novo + casco + página). "Pronto": **34 consultas, 213 a 343 ms a 5 ms, 0,9 a 1,4 s a 20 ms com CPU 4x**. "Começar preparo": **50 a 220 consultas, 0,8 a 1,3 s a 5 ms, 1,9 a 3,9 s a 20 ms** (ver achado A1). Envio do cliente: 22 consultas, 142 a 160 ms a 5 ms, 523 a 550 ms a 20 ms com CPU 4x. | Resposta otimista: o usuário vê a mudança na hora (estimado < 50 ms); o servidor confirma depois | M | Trava otimista: em "Este pedido mudou em outra tela" a tela volta e avisa (já existe) | Nenhuma |
| 8 | Bundle do cliente | **Descartada** | JS da 1ª tela: 518 kB sem compressão, 161 kB transferidos; 465 kB disso é React e Next (3 maiores arquivos). O que cada tela soma por cima é 10 a 80 kB sem compressão. `qrcode` não vai para o navegador (só `src/infra/qr.ts`). `lucide-react` 10 a 12 kB com gzip por arquivo; `decimal.js` 12 kB com gzip nas telas de dinheiro. INP 16 a 32 ms com CPU 4x. | < 20 kB com gzip possíveis, sem efeito medido | M | — | Nenhuma |
| 9 | Fotos do cardápio | **Descartada** | Produção serve do Vercel Blob com cache de 1 ano (`vercel-blob-storage.ts:27`); o `sharp` só roda no envio da foto (ADR 0006); `/fotos` é só desenvolvimento (`_menu-photo.ts:23-24`, `immutable`). Cardápio no Pixel 7: 25 fotos, 73 kB no total; LCP 388 ms a 5 ms e 868 ms a 20 ms com CPU 4x. | — | — | — | Nenhuma |

---

## 3. Achados novos

| # | Achado | Evidência | Ganho | Esforço | Risco | Regra afetada |
|---|---|---|---|---|---|---|
| A1 | **"Começar preparo" baixa o estoque item por item** | `src/application/inventory/sales.ts:28-52` faz um laço por item; cada volta faz `lockItem` (`movement-repository.ts:113`, ler o item e travar o saldo) e `writeMovement` (`movements.ts:45-55`: inserir movimento, somar saldo, travar unidade, gravar auditoria). Log de um clique: **7 consultas por item, 9 itens = 63, a transação inteira 85**, tudo em série. Média do restaurante: 14 itens por pedido (p90 24, máx. 32). O cancelamento depois do preparo tem o mesmo laço (`sales.ts:77`). As linhas de saldo ficam travadas (`for update`) a transação inteira: dois cozinheiros com ingredientes em comum esperam um pelo outro. | −90 idas por clique com 14 itens: −0,45 s a 5 ms, −1,8 s a 20 ms (estimado pela contagem; bate com o medido: "Começar" − "Pronto" ≈ 0,6 a 1 s a 5 ms) | M | Médio: é o livro de estoque (princípio III). Mesmas movimentações, mesma ordem de trava por id, saldo = soma | Regra 5 (gravar em lote passa a valer para a baixa) |
| A2 | **A mesa do Lançar pedido lê todas as contas abertas duas vezes** | `staff-orders.ts:171` (`getStaffMenu`) e `:292` (`listTableOrders`) chamam `openTabsByTable` (`:94`), que lê todas as contas abertas do restaurante, os pedidos e os pagamentos delas, para achar uma mesa. A transação do cardápio tem 13 consultas em série; a tela faz 41 consultas e é a mais funda (18,8). | −4 a −6 idas na tela mais lenta: −20 a −30 ms a 5 ms, −80 a −120 ms a 20 ms (estimado) | P | Baixo | Regra 4 |
| A3 | **A ação lê a sessão duas vezes** | Log do "Começar preparo": sessão, usuário e membro no início da ação e de novo antes da nova renderização. O `cache()` do React não passa da ação para a renderização. | −3 idas por ação (estimado) se o contexto da ação for reaproveitado; com A1 e H2 resolvidos, o ganho cai para 1 ida | M | Pesquisar na spec se o Next 16 tem um jeito suportado; senão, não fazer | Regra 1 |
| A4 | **O método atual não vê o que mais pesa** | (1) Só 5 ms: a latência real é desconhecida e o tempo cresce em linha reta com ela (tabela por tela). (2) Conta consultas no total, não em série: a cozinha tem 22 consultas e profundidade 12,5; a mesa do Lançar tem 41 e 18,8. (3) Só GET de tela com restaurante vazio: as ações (o mais lento, até 3,9 s) e as atualizações automáticas nunca foram medidas, e a 012 mediu sem pedidos. (4) Nada do lado do navegador: o INP sai verde enquanto a tela fica parada 250 a 430 ms. (5) Sem partida a frio, sem TLS, sem o Neon acordando. | Método | P | — | Seção "Como medir" |

---

## 4. O que NÃO vale fazer

- **Ligar a pré-carga de novo (regra 10).** O motivo medido em 2026-11-29 continua: cada `refresh()`
  apaga a pré-carga e cada link visível pediria a página de novo. O ganho de navegação vem do
  indicador e do streaming, sem pré-carga.
- **SSE ou push agora (H4 c).** O pooler do Neon (PgBouncer em modo transação) não aceita `LISTEN`;
  um SSE teria de consultar o banco do mesmo jeito ou depender de um serviço novo, e prende uma
  função aberta por tela. O carimbo resolve o custo sem infraestrutura nova (princípio VII).
- **Redis, fila, CDN, trocar ORM ou banco.** Nada medido aqui pede isso: todo custo encontrado é
  número de idas em série, que se resolve com SQL em lote e menos consultas.
- **Mexer no bundle (H8)** ou nas **fontes** (83 kB, `latin`, `display: swap`): ganho de poucos kB
  sem efeito medido no INP.
- **Mexer nas fotos (H9):** já saem do Blob com cache de um ano, nas larguras certas.
- **Trocar `revalidatePath(..., "layout")` por `revalidatePath` da página (H7):** sem cache de dados
  não muda nada no servidor; o custo está nas gravações e na renderização da tela atual.
- **Diminuir a resposta da atualização automática** no volume real: 9 kB com gzip com 55 pedidos.
  Só pesa acima de 300 pedidos abertos, coisa que um restaurante não tem.
- **Cache Components / `use cache`** nas telas da equipe: tudo depende da sessão e muda a cada
  pedido; o ganho seria pequeno e a complexidade grande.

---

## 5. Plano (cada item independente, na ordem sugerida)

Os testes de contagem seguem `tests/integration/performance/submit-order.test.ts`
(`countingEnv`): contam as idas de um caso de uso e comparam dois tamanhos. A medição antes e
depois usa os roteiros de [`scripts/perf/`](../../scripts/perf/) com o banco a 5 e a 20 ms.

**Item 0. Medir em produção (pré-requisito do item 9; não é código do app).** Precisa do Ademir:
projeto na Vercel e banco no Neon. Conferir: `DATABASE_URL` com o host `-pooler` do Neon; função
na mesma região do banco (por exemplo Vercel `gru1` e Neon `aws-sa-east-1`, os dois em São Paulo);
rodar `ttfb.sh` e os roteiros contra o preview, a frio (depois de 5 min parado) e a quente. Sem isso,
H6 continua inconclusiva.

**Item 1. Baixa de estoque em lote (A1).**
- Teste vermelho: `tests/integration/performance/order-sale.test.ts`. "Começar preparo" de um pedido
  com 1 item de estoque e de um com 12 itens fazem o mesmo número de consultas (hoje 7 a mais por
  item); e o cancelamento depois do preparo também. Os testes de saldo e de livro que existem
  continuam verdes (saldo = soma das movimentações, ordem de trava por id).
- Mudança: `lockItems(ids)` com um `select ... for update order by id`; um `insert` para os
  movimentos, um `update ... from (values ...)` para os saldos, um para travar a unidade e um
  `insert` para a auditoria. Em `sales.ts` (venda e cancelamento) e no `writeMovement`.
- Medir: `action.mjs` a 5 e 20 ms (hoje 0,8 a 1,3 s e 1,9 a 3,9 s) e o log de um clique (hoje 85
  consultas na transação com 9 itens).
- Docs: regra 5 de `04-desempenho.md` ganha a baixa do pedido; `docs/sistema/estoque/03` cita a
  gravação em lote.

**Item 2. Botões da cozinha e do garçom com resposta otimista (H7).**
- Teste vermelho: teste de componente do `KitchenBoard` e do `ReadyList` (Testing Library): ao tocar
  "Começar preparo", o cartão vai para "Em preparo" antes de a ação responder; se a ação devolver
  "Este pedido mudou em outra tela", o cartão volta e o aviso aparece.
- Mudança: `useOptimistic` nos três botões (Começar, Pronto, Entregue).
- Medir: clique até a mudança com `action.mjs` e `pronto.mjs` a 20 ms com CPU 4x (hoje 0,9 a 3,9 s).
- Docs: `03-padroes-do-front.md` (botão de operação com resposta otimista) e uma regra nova em
  `04-desempenho.md`.

**Item 3. Casco numa consulta (H3).**
- Teste vermelho: em `tests/integration/performance/`, `getShellInfo` do gerente faz no máximo 4
  idas (`begin`, `set_config`, uma consulta, `commit`); hoje 7. O garçom (sem estoque) continua sem
  contar o Repor.
- Mudança: uma consulta com subconsultas para nome, Repor, saldo negativo e semanas de revisão
  (cada parte só para quem pode ver). Conferir em `indexes.test.ts` que não lê tabela inteira.
- Medir: `chain.sh` e `ttfb.sh` em garçom, caixa e itens a 5 e 20 ms (hoje profundidade ~10).
- Docs: regra 3.

**Item 4. Sessão numa consulta (H2, parte sem risco).**
- Teste vermelho: em `tests/integration/performance/`, `getSession` com cookie válido faz 1 consulta
  (hoje 2).
- Mudança: `advanced.database.joins: true` no `createAuth` e as relações do Drizzle entre sessões e
  usuários.
- Medir: `chain.sh` em qualquer tela (3 → 2 idas antes do resto).
- Docs: regra 1.
- **Decisão do Ademir, à parte:** `cookieCache` com `maxAge` de 60 a 300 s tira mais uma ida
  (estimado −5 ms a 5 ms e −20 ms a 20 ms por carga, atualização e ação). Custo: uma sessão encerrada
  continua valendo até o `maxAge`; papel e membro desativado não são afetados. Revê a decisão R3 da
  012. Recomendo deixar para depois do item 0, quando a latência real for conhecida.

**Item 5. Atualização automática com carimbo (H4 b).**
- Teste vermelho: em `tests/integration/performance/`, a checagem de cada tela (cozinha, garçom,
  caixa, conta, Lançar) faz uma transação com uma consulta; e testes de integração de que o carimbo
  muda quando um pedido entra, muda de situação, é cancelado, quando entra pagamento, sangria ou
  reforço. A consulta entra em `indexes.test.ts`.
- Mudança: rota `GET` pequena que devolve o carimbo da tela; o `AutoRefresh` pergunta primeiro e só
  chama `refreshScreenAction` quando mudou, com uma atualização completa a cada 60 s para o
  "atrasado" (ou o cálculo do atrasado passa para o cliente, que já recebe `serverNow`). A tela
  continua sem a página de erro do navegador com a internet ruim (validação de 2026-11-29).
- Medir: `replay.mjs` e `tick.mjs` com 50, 300 e 1.000 pedidos: consultas e kB por atualização sem
  novidade (hoje 21 e 51 a 613 kB) e o tempo até o pedido aparecer na cozinha (`carga.mjs`).
- Docs: regra nova "Carimbo antes de buscar" e a seção do tablet passa a ser o caso geral.

**Item 6. Navegação com retorno imediato (H1).**
- Teste vermelho: teste de ponta a ponta (Playwright) com a resposta do servidor atrasada 1 s pela
  interceptação de rota: depois do clique no menu, o item clicado mostra o estado de carregando em
  menos de 100 ms e o `h1` antigo some ou fica marcado como ocupado; e, com `AutoRefresh` rodando, o
  esqueleto nunca aparece numa atualização automática.
- Mudança: `useLinkStatus` no item do menu (`nav.tsx`) e `loading.tsx` com o `PageHeader` e um
  esqueleto em `pedidos`, `caixa` e `estoque`. A pré-carga continua desligada.
- Medir: `nav.mjs` a 5 e 20 ms com CPU 4x (hoje 1ª mudança = tela pronta, 248 a 426 ms).
- Docs: regra 10 (texto da premissa "sem `loading.tsx`") e `03-padroes-do-front.md`.

**Item 7. Mesa do Lançar pedido sem ler todas as contas (A2).**
- Teste vermelho: em `tests/integration/performance/`, `getStaffMenu` e `listTableOrders` de uma
  mesa fazem o mesmo número de consultas com 1 e com 10 outras contas abertas, e menos que hoje.
- Mudança: ler a conta aberta só da mesa pedida em vez de `openTabsByTable`.
- Medir: `chain.sh` e `ttfb.sh` em `/pedidos/lancar/[mesa]` (hoje 41 consultas, profundidade 18,8).
- Docs: regra 4.

**Item 8. `begin` e `set_config` numa ida (H5).**
- Teste vermelho: em `tests/integration/performance/`, uma transação do restaurante com uma leitura
  faz 3 idas (hoje 4). `tests/integration/access/cross-tenant.test.ts` continua verde.
- Mudança: `withTenantTx` manda `begin` e `set_config` juntos, com o id validado como UUID.
- Medir: `ttfb.sh` a 20 ms nas telas prioritárias.
- Docs: ADR 0004 e regra 3.

**Item 9. Método de medição (A4).** Pode ir junto com o item 1.
- `scripts/perf/` ganha os roteiros de [`scripts/perf/`](../../scripts/perf/): profundidade por tela (5 e 20 ms),
  ações da cozinha, envio do pedido, atualização com volume e clique até a 1ª mudança.
- Docs: seção "Como medir" de `04-desempenho.md`, com a profundidade como número principal e a
  tabela por tela acima como linha de base.

### Ganho esperado somando os itens 1 a 8 (estimado)

| Medida | Hoje (20 ms) | Depois (20 ms, estimado) |
|---|---|---|
| "Começar preparo", clique até a tela mudar | 1,9 a 3,9 s | < 50 ms na tela; servidor ~0,7 s |
| "Pronto" | 0,9 a 1,4 s | < 50 ms na tela |
| Clique no menu até a 1ª mudança | 248 a 426 ms | < 50 ms |
| Profundidade de garçom, caixa e itens | ~10 | ~5 a 6 |
| Profundidade da mesa do Lançar | 18,8 | ~11 a 13 |
| Atualização da cozinha sem novidade | 21 consultas, 51 kB | ~6 consultas, < 1 kB |

---

## 6. Depois (medido)

Medido em 2026-12-02 no fim da implementação, mesma máquina, mesmo restaurante de exemplo, 55
pedidos abertos (`scripts/perf/open-orders.sh 50`), gerente logado (`scripts/perf/seed-cookie.mjs`).
Três apps de produção lado a lado: banco direto, a 5 ms e a 20 ms. **Tela inteira** (`METRIC=time_total`
no `ttfb.sh`), mediana de 15; profundidade = (20 ms − local) ÷ 20.

### Telas

| Tela | Local | a 5 ms | a 20 ms | Profundidade antes | Depois |
|---|---|---|---|---|---|
| `/pedidos/cozinha` | 25 ms | 96 ms | 192 ms | 12,5 | **8,4** |
| `/pedidos/garcom` | 13 ms | 39 ms | 141 ms | 10,5 | **6,4** |
| `/pedidos/lancar` | 14 ms | 53 ms | 206 ms | 15,8 | **9,6** |
| `/pedidos/lancar/[mesa]` | 22 ms | 117 ms | 318 ms | 18,8 | **14,8** |
| `/caixa` | 15 ms | 51 ms | 187 ms | 10,4 | **8,6** |
| `/caixa/[id]` | 18 ms | 64 ms | 244 ms | 15,5 | **11,3** |
| `/estoque/itens` | 15 ms | 51 ms | 143 ms | 10,2 | **6,4** |

O piso caiu de 10 para 5: sessão 2 (sessão com usuário, membro) + casco 3 (`begin` com o
restaurante, a consulta, `commit`). SC-002 (≤ 7): garçom e itens sim; **caixa não (8,6)**. O caminho
mais longo do caixa agora é a situação do caixa (`getCurrentCashSession`: fuso, turno, pagamentos
do turno e lançamentos, 4 consultas em série); juntar essas leituras fica para uma próxima vez.

Achado durante a medição (D9 do plano): depois do casco, o caminho mais longo do garçom era a
leitura dos pedidos, com 4 consultas em série (pedidos, linhas, adicionais, retiradas), e o do
caixa as contas abertas, com 3. Viraram 2 e 1 (`order-load.test.ts`, `open-tabs.test.ts`).

### Ações e navegação

| Medida | Antes | Depois |
|---|---|---|
| "Começar preparo", clique até o cartão mudar, 20 ms | 1,9 a 3,9 s | **36 a 58 ms** (82 a 124 ms com CPU 4x) |
| "Começar preparo", resposta do servidor, 20 ms, CPU 4x | 1,9 a 3,9 s | 0,80 a 0,99 s |
| "Começar preparo", resposta do servidor, 5 ms, CPU 4x | 0,8 a 1,3 s | 0,35 a 0,50 s |
| "Começar preparo", consultas | 50 a 220 (cresce com os itens) | 38 a 41 (não cresce) |
| "Pronto", clique até o cartão mudar, 20 ms, CPU 4x | 0,9 a 1,4 s | **94 a 173 ms** (29 a 54 ms sem CPU 4x) |
| "Pronto", resposta do servidor, 20 ms, CPU 4x | 0,9 a 1,4 s | 0,42 a 0,51 s |
| "Pronto", consultas | 34 | 22 |
| Clique no menu até a 1ª mudança, 20 ms, CPU 4x | 248 a 426 ms | **5 a 6 ms** |
| Clique no menu até a tela pronta, 20 ms, CPU 4x | 248 a 426 ms | 266 a 359 ms |
| Clique no menu até a tela pronta, 5 ms | 64 a 143 ms | 64 a 122 ms |
| Envio do pedido pelo QR code, 5 ms | 142 a 160 ms, 22 consultas | 147 a 171 ms, 21 consultas |

O "clique até mudar" conta o tempo do próprio Playwright (achar o botão, clicar): o retorno na tela
é a primeira renderização depois do toque.

### Atualização automática da cozinha (55 pedidos abertos)

| | Antes | Depois |
|---|---|---|
| Sem novidade (a cada 5 s) | 21 consultas, 51 kB, 103 ms a 5 ms | **5 consultas, 44 bytes**, 31 ms a 5 ms (113 ms a 20 ms) |
| Com novidade, ou a cada 60 s | 21 consultas, 51 kB | 13 consultas, 49 kB, 83 ms a 5 ms |

SC-003 (≤ 7 consultas e < 1 kB sem novidade): sim.

### O que a medição desmentiu: `loading.tsx`

A hipótese 1 dizia que um esqueleto por grupo de telas faria a tela mudar "quando o servidor começa a
responder" (marcada como HIPÓTESE). Medido com o esqueleto em pedidos, caixa e estoque, banco a
5 ms, CPU normal: a 1ª mudança passou a 1 ms (o ícone do menu), mas a **tela pronta foi de 64 a
143 ms para 324 a 340 ms**. O React, depois de mostrar o esqueleto de um `Suspense`, segura o
conteúdo por pelo menos 300 ms para não piscar. Sem o esqueleto, só com o ícone girando: 1ª mudança
1 ms e tela pronta 64 a 122 ms. O `loading.tsx` saiu; a regra 10 de `04-desempenho.md` diz por quê.

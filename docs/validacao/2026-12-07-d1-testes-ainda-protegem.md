# Validação D1.1 a D1.4: os testes ainda protegem o sistema? (9c36187 → main 3eec604)

Data: 2026-12-07, entre 22:22 e 23:15 UTC. Só leitura: nada foi alterado no repositório.
Main validado: `3eec604` (Merge pull request #64). Máquina: contêiner na nuvem, 4 núcleos, 15 GB,
PostgreSQL 17 no Docker, telas na imagem `mcr.microsoft.com/playwright:v1.63.0-noble` (a mesma da CI).

## 1. Tabela

| ID | Status | Gravidade | Evidência e notas |
|----|--------|-----------|-------------------|
| D1.1 | Problema | Melhoria | O PR #52 (`fad95fe`, commit `64b3700`) só acrescentou uma espera em `seriousViolations` (`tests/screens/fixtures.ts:115-117`): espera `document.title` não vazio por até 5 s e, se não chegar, **roda o axe do mesmo jeito**, que acusa `document-title`. O próprio PR traz o teste disso (`tests/screens/layout.spec.ts`, "falha quando a página não tem <title>"). Os três `seriousViolations` do e2e já esperavam o título desde `26aa803` (2026-11-22) com `await expect(page).toHaveTitle(/\S/)`, que **reprova** a tela sem título: `tests/e2e/accessibility.spec.ts:22`, `tests/e2e/cash.spec.ts:11`, `tests/e2e/comandas.spec.ts:25`. Nenhuma checagem saiu: contagem de `seriousViolations(`/`checkLayout(` por arquivo é igual ou maior em main do que em 9c36187 (`git grep -c`; ex.: accessibility 49 → 49, cash 9 → 9, telas operations 8 → 8; comandas novas: e2e 8, telas 16). Das 54 páginas (`app/**/page.tsx`) mais a página "Não encontrado", **5 telas nunca passam pelo axe** (já era assim antes de 9c36187): `/convite/[token]`, `/redefinir-senha`, `/sem-acesso`, `/caixa/turnos/[id]/imprimir` e `app/not-found.tsx`. `/sem-acesso` e `/convite` são abertas nos e2e (`cash.spec.ts:31`, `cash.spec.ts:215`, `ordering.spec.ts:249`), mas sem axe. Ver Problema 2. |
| D1.2 | Problema | Melhoria | 44 arquivos de teste que já existiam em 22bb69f mudaram até main (tabela da seção 3). **36 só ganharam testes novos** (da comanda, da identidade ou das validações) e não tocaram em asserção antiga. Mudaram asserção ou preparo antigo: os 5 e2e de 009 a 015 (`useTableTabs` antes do cenário, PR #49, decisão do dono de 2026-12-04), 3 testes da identidade (spec 022, PR #47: cores da cozinha, marca OrderMenu e cor do link), 1 do tablet (PR #60, `touch` virou `tabletCheck`) e o cadastro (`tab_mode` = CARD, PR #49). Todas as mudanças de comportamento são intencionais e documentadas; nenhuma afrouxou o teste. O que está errado é o texto da spec 021: `specs/021-comanda-individual/spec.md:298` (SC-004, "todos os testes existentes sem edição") e `specs/021-comanda-individual/tasks.md:13` ("Nenhum teste das specs 009 a 020 muda") continuam prometendo zero edição, embora a FR-002 (`spec.md:247`) já diga que a única mudança é pôr o restaurante de teste em Conta por mesa, e mesmo essa frase não conta as mudanças da 022 e do #60. Ver Problema 3. |
| D1.3 | OK | | Nenhum `.skip`, `.only`, `.todo`, `test.fixme`, `skipIf` ou `xit` novo (`git diff 9c36187 origin/main \| grep -E '^\+.*\.(skip\|only\|todo\|fixme)\('` vazio; e `grep` no repositório inteiro não acha nenhum). Cobertura: a função `gate` com 100% em linhas, desvios, funções e comandos (`vitest.config.mts:27`) não mudou; o diff só **acrescenta** a régua `comandas` (`vitest.config.mts:119-129`) e inclui `tests/support/**/*.test.ts` na unidade. Stryker: `stryker.config.json` sem mudança (`thresholds` 100/100/100, `mutate` = todo `src/domain`, o que já inclui `tab-card.ts`, `tab-mode.ts`, `order-origin.ts`). Tolerância das imagens: `playwright.config.ts:10` igual (`maxDiffPixelRatio: 0.001, threshold: 0.2`) e nenhum `maxDiffPixels`/`threshold` novo nos testes. Testes apagados ou renomeados: nenhum (`git diff --name-status --diff-filter=DR 9c36187 origin/main` vazio). Imagens de referência: as 78 foram regravadas uma vez só, em `680541b` "test(021): imagens de referência das telas com a identidade OrderMenu" (PR #47, spec 022, mudança visual esperada: paleta, fonte e marca). Comparei pixel a pixel cada imagem antes e depois: a que menos mudou mudou 1,56% dos pixels (`tablet-boas-vindas-computador-light`), 15 vezes a tolerância de 0,1%; a que mais mudou, 86,9%. Nenhuma foi regravada sem mudança visual. |
| D1.4 | Problema | Importante | **CI do main**: `gh run list -R AdemirSchramm1/Sistema_Restaurante --branch main` → run 47699843045 em `3eec604`, `completed success`, 13m21s; **24 de 24 jobs verdes** (estatico, changes, unidade, e2e, 2 mutacao, 10 integracao, 8 telas). Os runs de #62 e #63 aparecem `cancelled` porque o merge seguinte, segundos depois, cancelou o anterior (`concurrency`); o código deles está no run verde de 3eec604. **Local**: 19 de 20 comandos passaram (seção 2). Falhou o `test:e2e`: 31 de 32; o teste `accessibility.spec.ts:88` falhou na linha 154. Repetido 8 vezes, falhou 2 (3 de 9 no total). A causa está no teste, não no app: ver Problema 1. |

## 2. Comandos locais (D1.4)

Hora de início em UTC. As integrações usaram `TEST_DATABASE_URL` como na CI; e2e e telas usaram `pnpm build` limpo e o ambiente do job da CI.

| Comando | Resultado | Tempo | Início |
|---|---|---|---|
| `pnpm format:check` | OK, "All matched files use Prettier code style!" | 11 s | 23:05 |
| `pnpm lint` | OK | 19 s | 22:25 |
| `pnpm typecheck` | OK | 16 s | 22:25 |
| `pnpm test:unit` | OK, 211 arquivos, 1744 testes | 53 s | 22:26 |
| `pnpm test:integration` | OK, 131 arquivos, 786 testes | 7 min 00 s | 22:27 |
| `pnpm test:comandas` | OK, 158 testes, cobertura 100/100/100/100 | 1 min 06 s | 22:34 |
| `pnpm test:billing` | OK, 334 testes, 100% | 2 min 20 s | 22:35 |
| `pnpm test:cash` | OK, 223 testes, 100% | 1 min 31 s | 22:37 |
| `pnpm test:orders` | OK, 1002 testes, 100% | 3 min 29 s | 22:39 |
| `pnpm test:staff` | OK, 298 testes, 100% | 1 min 50 s | 22:42 |
| `pnpm test:stock` | OK, 832 testes, 100% | 2 min 41 s | 22:44 |
| `pnpm test:menu` | OK, 2003 testes, 100% | 3 min 25 s | 22:47 |
| `pnpm test:audit` | OK, 118 testes, 100% | 26 s | 22:50 |
| `pnpm test:mutation` (todo o domínio, sem dividir) | OK, nota 100,00: 3591 mortos, 5 por tempo, 0 sobreviventes, 0 sem cobertura | 3 min 13 s | 22:51 |
| `pnpm build` (antes do e2e e das telas) | OK | 40 s | 22:53 |
| `pnpm test:e2e` | **Falhou**: 31 de 32; `accessibility.spec.ts:88`, linha 154 | 1 min 49 s | 22:54 |
| `pnpm test:screens` (Chromium e WebKit) | OK, 1055 de 1055 | 16 min 12 s | 22:56 |
| e2e `accessibility.spec.ts:88 --repeat-each 8` | 6 passaram, 2 falharam, os dois na linha 154 | 53 s | 23:12 |

Nota: `test:unit` sozinho mostra 99,94% de linhas (`src/application/ordering/order-input.ts:62-63` só é coberto pela integração); isso não é régua, e o portão `test:orders`, que soma as duas, dá 100%.

## 3. Os 44 arquivos de teste anteriores à comanda alterados em 22bb69f..main (D1.2)

"Mudou o comportamento testado?" responde se alguma asserção ou preparo que já existia mudou. "Não (só acréscimo)" quer dizer que o diff só tem linhas novas (testes novos ou import).

| # | Arquivo | Área (spec) | Commits (PR) | Motivo | Mudou o comportamento testado? |
|---|---|---|---|---|---|
| 1 | src/application/authorization-guard.test.ts | guarda de sessão | a10a03c, ce14021 (#46) | ações do tablet da comanda entram na lista de telas públicas | Não (só acréscimo) |
| 2 | src/application/ordering/order-input.test.ts | pedidos (009/015) | a10a03c, 73ce453 (#46) | entrada do pedido com a comanda | Não (só acréscimo) |
| 3 | src/components/audit/entry-labels.test.ts | auditoria (019) | a10a03c, 0259a86 (#46) | rótulos da auditoria das comandas | Não (só acréscimo) |
| 4 | src/components/audit/field-labels.test.ts | auditoria (018) | a10a03c, 0259a86 (#46) | idem | Não (só acréscimo) |
| 5 | src/components/billing/format.test.ts | conta (011) | a10a03c, c88bcab (#46) | texto do lugar da comanda | Não (import + testes novos) |
| 6 | src/components/billing/open-tabs.test.tsx | caixa (011) | a10a03c, c88bcab, 0d52993 (#46) | dono da conta no Caixa | Não (só acréscimo) |
| 7 | src/components/billing/payment-form.test.tsx | conta (011) | a10a03c, 890276f (#46) | pagamento da conta da comanda | Não (só acréscimo) |
| 8 | src/components/billing/tab-detail.test.tsx | conta (011) | a10a03c, c88bcab, 0d52993 (#46) | origem do pedido e dono da conta | Não (só acréscimo) |
| 9 | src/components/billing/tab-print.test.tsx | conta impressa (011) | a10a03c, c88bcab (#46) | conta impressa da comanda | Não (só acréscimo) |
| 10 | src/components/billing/tabs-report.test.tsx | contas fechadas (011) | a10a03c, c88bcab (#46) | coluna da comanda | Não (só acréscimo) |
| 11 | src/components/billing/view.test.ts | conta (011) | a10a03c, 0d52993 (#46) | visão da conta da comanda | Não (só acréscimo) |
| 12 | src/components/cash/close-result.test.tsx | caixa do dia (014) | a10a03c, 890276f (#46) | comandas abertas no fechamento | Não (só acréscimo) |
| 13 | src/components/cash/format.test.ts | caixa do dia (014) | a10a03c, 890276f (#46) | texto "comandas abertas" | Não (só acréscimo) |
| 14 | src/components/cash/view.test.ts | caixa do dia (014) | a10a03c, 890276f (#46) | idem | Não (só acréscimo) |
| 15 | src/components/forms/error-messages.test.ts | mensagens (transversal) | a10a03c, 0259a86, 21f47b9, 85a9cc3 (#46) | mensagens novas da comanda | Não (só acréscimo) |
| 16 | src/components/layout/app-shell.test.tsx | casco (012) | 6e7c377 (#47); a10a03c, c88bcab (#46); 64274fd (#59) | marca OrderMenu (022); menu Comandas (021); 64274fd só troca "spec 021" por "spec 022" no nome | **Sim, intencional**: "a marca é só o nome do produto" (texto "Sistema Restaurante") virou a logo OrderMenu (`app-shell.test.tsx:100-121`) |
| 17 | src/components/layout/nav.test.tsx | menu (013) | 6e7c377 (#47); a10a03c, c88bcab (#46); 64274fd (#59) | menu da identidade e item Comandas | Não (só acréscimo) |
| 18 | src/components/movements/movement-table.test.tsx | lançamentos (011) | a10a03c, c88bcab, 0d52993 (#46) | origem do pedido na baixa | Não (só acréscimo) |
| 19 | src/components/ordering/access-timer.test.tsx | celular (009) | a10a03c, 85a9cc3 (#46) | prazo do acesso pela comanda | Não (só acréscimo) |
| 20 | src/components/ordering/cart.test.tsx | carrinho (009/016) | a10a03c, e2fd994 (#46) | carrinho no tablet com a comanda | Não (import + testes novos) |
| 21 | src/components/ordering/kitchen-board.test.tsx | cozinha (009/012) | 5e352c0 (#47); a10a03c, c88bcab (#46); 64274fd (#59); 54fb5ce (#62) | cores de status do manual (022); origem do pedido (021); aviso de falha de rede (validação 020) | **Sim, intencional**: Recebido/Em preparo/Pronto passam de warning/primary/success para info/warning/success (`kitchen-board.test.tsx:161-182`) |
| 22 | src/components/ordering/menu-app.test.tsx | cardápio do celular (009/013) | a10a03c, 40d5c29, 85a9cc3, 8af4844 (#46) | celular pela comanda; destaque da linha do carrinho | Não (só acréscimo) |
| 23 | src/components/ordering/ready-list.test.tsx | garçom (010) | a10a03c, c88bcab (#46); 54fb5ce (#62) | origem do pedido; aviso de falha de rede | Não (só acréscimo) |
| 24 | src/components/ordering/tablet-shell.test.tsx | tablet (016) | a10a03c, e2fd994 (#46) | etapa da comanda no tablet | Não (import + testes novos) |
| 25 | src/components/sales/sales-report.test.tsx | vendas (014) | a10a03c, 890276f (#46) | vendas por comanda | Não (só acréscimo) |
| 26 | src/components/sales/view.test.ts | vendas (014) | a10a03c, 890276f (#46) | idem | Não (só acréscimo) |
| 27 | src/components/staff-ordering/table-grid.test.tsx | Lançar pedido (015) | a10a03c, c5ef5a8 (#46) | grade com a etapa da comanda | Não (só acréscimo) |
| 28 | src/components/staff-ordering/table-orders.test.tsx | Pedidos da mesa (015) | a10a03c, c5ef5a8 (#46) | pedidos por comanda | Não (só acréscimo) |
| 29 | src/components/staff-ordering/table-screen.test.tsx | Lançar pedido (015) | a10a03c, c5ef5a8 (#46) | garçom lança na comanda | Não (só acréscimo) |
| 30 | src/components/ui/primitives.test.tsx | tema (012) | 6e7c377, 4ea4750 (#47); 64274fd (#59) | hover e link no vermelho do manual (022) | **Sim, intencional**: o TextLink deixou de ter `text-primary`; a asserção saiu (`primitives.test.tsx:115-120`) e voltou mais forte em teste novo (`:123`, exige `text-primary-soft-foreground` e proíbe `text-primary`) |
| 31 | src/components/ui/tokens.test.ts | tema (012) | 6e7c377 (#47); 64274fd (#59) | paleta do manual OrderMenu e contrastes novos | Não (só acréscimo de pares de contraste) |
| 32 | src/domain/access/permissions.test.ts | permissões (transversal) | a10a03c (#46) | permissões das comandas | Não (só acréscimo) |
| 33 | src/domain/ordering/staff-request.test.ts | Lançar pedido (015) | a10a03c, d1e8876 (#46) | garçom lança na comanda | Não (só acréscimo) |
| 34 | tests/e2e/accessibility.spec.ts | acessibilidade (009 a 016) | 2849d12 (#49) | restaurante novo nasce em Comanda; cenários de mesa trocam o modo antes | Não (só preparo: `useTableTabs` nas linhas 94 e 191) |
| 35 | tests/e2e/billing.spec.ts | conta (011) | 2849d12 (#49); cb760c2 (#58) | idem; título da aba "Conta · OrderMenu" | Não (preparo na linha 57; asserção nova e mais forte na linha 171) |
| 36 | tests/e2e/cash.spec.ts | caixa do dia (014) | 2849d12 (#49) | idem | Não (só preparo, linha 46) |
| 37 | tests/e2e/ordering.spec.ts | pedidos (009/010) | 2849d12 (#49) | idem | Não (só preparo, linhas 25, 223, 262) |
| 38 | tests/e2e/staff-ordering.spec.ts | Lançar pedido (015) | 2849d12 (#49) | idem | Não (só preparo, linha 34) |
| 39 | tests/integration/ordering/tablet-repository.test.ts | tablet (016) | 20c3e6d (#60) | checagem do tablet numa consulta só (CI estourava 200 ms) | Não no comportamento: o sinal de vida continua no máximo 1 vez por minuto; a função testada mudou de `touch` para `tabletCheck`, e o teste ganhou "nunca grava no acesso encerrado" e um teste novo (`:74-118`) |
| 40 | tests/integration/performance/screen-stamp.test.ts | carimbo das telas (020) | f75f780 (#64) | carimbo muda com mesas, turno, taxa e cardápio | Não (só acréscimo) |
| 41 | tests/integration/performance/tablet-status.test.ts | tablet (016) | d593988 (#60) | checagem faz 4 idas ao banco | Não (só acréscimo; o teste de 60 tablets em menos de 200 ms ficou igual) |
| 42 | tests/integration/performance/tenant-tx.test.ts | transação (020) | a2972a1 (#61) | conexão derrubada não vira erro solto | Não (import + teste novo) |
| 43 | tests/integration/sign-up-restaurant.test.ts | cadastro (001/002) | b840a6c, 2849d12 (#49) | restaurante novo nasce em Comanda | **Sim, intencional**: a asserção agora exige `tab_mode: "CARD"` (`sign-up-restaurant.test.ts:24-28`), decisão do dono de 2026-12-04 |
| 44 | tests/screens/layout.spec.ts | asserções de tela (013) | 64b3700 (#52); 31d8458 (#54) | o axe espera o título; folhas de QR cabem no celular | Não (só acréscimo) |

Além desses arquivos, o preparo de todos os testes de integração mudou em `tests/integration/harness.ts:119` (PR #49): `newRestaurant` põe o restaurante em Conta por mesa. Efeito: os testes de integração de 009 a 020 só rodam no modo Conta por mesa; o modo Comanda, que agora é o padrão, é coberto pelos testes próprios da comanda (`test:comandas`, 158 testes, e as partes `comandas` dos outros portões). Isso bate com a decisão do dono e não é um problema, mas vale saber.

## 4. Problemas

### Problema 1 (D1.4, Importante): o e2e de acessibilidade trata o toque otimista da cozinha como confirmação

**O que acontece.** Em `tests/e2e/accessibility.spec.ts:148-154` o teste toca "Pronto" na cozinha, espera o cartão aparecer em "Prontos" e vai direto para `/pedidos/garcom`, esperando o pedido lá por 5 s. Desde a spec 020 (`273ce53`, "perf(020): cozinha e garçom respondem no toque (useOptimistic)", PR #45), o cartão vai para "Prontos" **no toque, antes de o servidor responder** (`src/components/ordering/optimistic-step.tsx:9-16`). Então a espera da linha 150 deixou de provar que o servidor gravou: às vezes a tela do garçom carrega antes de o pedido virar Pronto no banco, e o garçom só atualiza a cada 5 s (`app/(app)/pedidos/garcom/page.tsx:26`, `AutoRefresh seconds={5}`), o mesmo prazo do `expect`. O teste foi escrito em 2026-11-08 (`1686ef5`), antes da resposta otimista, e não mudou depois.

O app está certo: nas 9 execuções, inclusive nas 3 que falharam, o pedido terminou `READY` no banco (`select … from orders` no restaurante de cada execução). O que falha é o teste, que pode reprovar um PR sem motivo (pela regra de 100% verde). Na CI não falhou desde 2026-12-02 (nenhum job `e2e` reprovado nos runs com falha desde então), mas aqui falhou 3 vezes em 9.

**Como reproduzir.** Com o banco migrado e `pnpm build`:
`E2E_START="pnpm start" pnpm exec playwright test --project=chromium --trace off tests/e2e/accessibility.spec.ts:88 --repeat-each 8 --workers 2`
Resultado aqui: 2 de 8 falham em `accessibility.spec.ts:154` ("element(s) not found", a tela mostra "Nenhum pedido pronto para levar.").

**Correção proposta** (um PR só de teste): antes de sair da cozinha, esperar a resposta do servidor, não o desenho otimista. Por exemplo, envolver o toque com `page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/pedidos/cozinha")`, ou esperar o cartão em "Prontos" deixar de estar pendente (se o cartão pendente ganhar `aria-busy`, o teste espera `aria-busy="false"`, e o leitor de tela ganha junto). O mesmo padrão aparece em `accessibility.spec.ts:244-252` (passa porque o `click` em "Entregue" espera mais que 5 s), e vale revisar os outros e2e que conferem a coluna "Prontos" logo antes de trocar de tela.

### Problema 2 (D1.1, Melhoria): 5 telas nunca passam pelo axe

**O que acontece.** `/convite/[token]`, `/redefinir-senha`, `/sem-acesso`, `/caixa/turnos/[id]/imprimir` e a página "Não encontrado" (`app/not-found.tsx`) não têm checagem de acessibilidade em nenhum teste. Não é efeito do PR #52: já era assim em 9c36187.

**Como reproduzir.** `grep -rn "redefinir-senha\|sem-acesso\|imprimir" tests/e2e tests/screens` não acha `seriousViolations` nessas telas; `find app -name page.tsx` lista as rotas.

**Correção proposta.** Acrescentar as 5 ao `tests/e2e/accessibility.spec.ts`: `/redefinir-senha` com o link do e-mail de recuperação (o teste já tem `lastMailTo`), `/convite/[token]` com o link do convite, `/sem-acesso` com um garçom abrindo `/estoque/itens`, o relatório impresso do turno depois de fechar o caixa, e um endereço que não existe para a página "Não encontrado".

### Problema 3 (D1.2, Melhoria): a spec 021 ainda promete "nenhum teste antigo editado"

**O que acontece.** `specs/021-comanda-individual/spec.md:298` (SC-004: "todos os testes existentes sem edição") e `specs/021-comanda-individual/tasks.md:13` ("Nenhum teste das specs 009 a 020 muda") não batem com o que aconteceu: 5 e2e e o harness trocam o modo (PR #49), 3 testes antigos mudaram com a identidade (spec 022, PR #47) e o do tablet com o PR #60. A FR-002 (`spec.md:247`) foi atualizada só para a troca de modo. Quem ler a spec acredita que os testes antigos estão intactos.

**Como reproduzir.** `git diff 22bb69f origin/main -- tests src` e a tabela da seção 3.

**Correção proposta** (PR só de docs): na SC-004 e na tasks.md, dizer que os testes de 009 a 020 continuam valendo sem afrouxar nada, e listar as exceções: o restaurante de teste é posto em Conta por mesa (revisão de 2026-12-04), as asserções visuais seguem o manual OrderMenu (spec 022) e o teste do sinal de vida segue a checagem numa consulta só (PR #60).

# Revalidação D1.1 a D1.4: os testes ainda protegem o sistema? (9c36187 → main 124c058)

Data: 2026-12-25 22:51 a 2026-12-26 00:04 UTC. Só leitura: nada foi alterado no repositório (código,
testes e configuração intactos; `git status` limpo). Main validado: `124c058` (Merge pull request
#100). Comparação com a validação anterior: main `3eec604`, 2026-12-07
([relatório](2026-12-07-d1-testes-ainda-protegem.md)). Entre as duas: 119 commits, PRs #65 a #100.
Máquina: contêiner na nuvem, 4 núcleos, 15 GB, PostgreSQL 17 no Docker, telas na imagem
`mcr.microsoft.com/playwright:v1.63.0-noble` (a mesma da CI).

## 1. Tabela

| ID | Status | Gravidade | Evidência e notas |
|----|--------|-----------|-------------------|
| D1.1 | Problema | Melhoria | **Medido em execução, não só no código.** Pus um observador fora do repositório ([`axe-hook.cjs`](../../scripts/validacao/d1-revalidacao-124c058/axe-hook.cjs), carregado por `NODE_OPTIONS`, sem mudar teste nem resultado) que grava, a cada chamada do axe, a URL e o `document.title` daquele instante. Em `pnpm test:e2e` + `pnpm test:screens` foram **1042 chamadas do axe; 1040 com título** e as 2 sem título são o teste do próprio verificador (`tests/screens/layout.spec.ts:418` "falha quando a página não tem <title>", uma por motor, que exige `document-title`). **Todas as 55 telas com conteúdo passam pelo axe**, mais a página "Não encontrado" (`/endereco-que-nao-existe`); só `app/page.tsx` (`/`) não passa, e ele só redireciona (`redirect(...)`, sem tela). Lista por tela em [`saida-axe-por-tela.txt`](../../scripts/validacao/d1-revalidacao-124c058/saida-axe-por-tela.txt). As 5 telas que faltavam em 07/12 entraram no PR #72 (`2bbe3bf`, `tests/e2e/accessibility.spec.ts:54`). No código: `tests/screens/fixtures.ts:117-119` espera o título (até 5 s; se não vier, o axe acusa); `tests/e2e/accessibility.spec.ts:23`, `cash.spec.ts:11`, `comandas.spec.ts:25` e o novo `discounts.spec.ts:8` reprovam sem título (`expect(page).toHaveTitle(/\S/)`). **A exceção:** `tests/e2e/monitoring.spec.ts:35` (spec 027, `d968989`, PR #91) chama `new AxeBuilder(...)` direto, sem esperar o título, logo depois de uma Server Action ("Gerar erro de teste"). É a única checagem de `/equipe/monitoramento` e é o mesmo cenário que o PR #52 tratou (título que chega depois por streaming). Passou aqui, mas pode acusar `document-title` de vez em quando numa CI ocupada. Ver Problema 1. |
| D1.2 | Problema | Melhoria | Os **44 arquivos** da validação anterior foram conferidos de novo: a tabela da seção 3 mantém o que valia até `3eec604` e acrescenta a coluna "Depois de 3eec604". 28 deles mudaram outra vez; **nenhuma asserção antiga saiu ou ficou mais fraca**: são acréscimos, o modo de conta declarado (`newRestaurant(env, "TABLE")`, `useTabMode(page, "TABLE")`, PR #83 `b9d0623`), a correção do Problema 1 de 07/12 (`tapAndSave`, PR #71) e duas asserções que ficaram **mais fortes** (`kitchen-board.test.tsx:181` exige `border-l-warning-strong`, PR #65; `tenant-tx.test.ts` virou 3 casos e passou a exigir que o gravado seja desfeito, PR #68). Um teste mudou de arquivo com a mesma asserção: o aviso das mesas com conta aberta saiu de `cash/format.test.ts` para `cash/close-warnings.test.ts:5-12` (PR #94, `ef4bf4e`). **Além dos 44, mais 99 arquivos de teste que já existiam em 22bb69f mudaram depois de 3eec604** (143 no total): 8 só ganharam testes, 83 só ganharam o modo declarado e imports, e 8 mudaram asserção ou preparo por um motivo documentado (lista completa em [outros 99](2026-12-25-d1-revalidacao-outros-99.md), revisados um a um). A promessa da spec foi corrigida no PR #73 (`spec.md:255`, FR-002, e `spec.md:316`, SC-004), **mas sobrou uma frase**: `specs/021-comanda-individual/spec.md:69` (US1, cenário 5) ainda diz "todos os testes das specs 009 a 020 passam sem edição" (`git blame` → `73ce453`, 2026-12-03). Ver Problema 2. |
| D1.3 | OK | | **Nenhum** `.skip`, `.only`, `.todo`, `test.fixme`, `skipIf`, `runIf`, `fails`, `xit` ou `xdescribe` novo: `git diff 9c36187 origin/main \| grep -nE '^\+.*(\.(skip\|only\|todo\|fixme\|skipIf\|runIf\|fails)\(\|\bxit\(\|\bxdescribe\(\|test\.fail\()'` vazio, e `git grep` no main inteiro também. Nenhum `Stryker disable`, `v8 ignore`, `c8 ignore` ou `istanbul ignore` novo. **Cobertura** (`vitest.config.mts`): a função `gate` continua com 100/100/100/100 (`vitest.config.mts:78-84`); a régua da unidade continua 95/90/95, 90/80, 90/80 (`:158-168`, só virou constante `unitCoverage`); o diff só **acrescenta** portões (`comandas`, `access` da spec 026, `monitoring` da spec 027) e o `exception-review-repository.ts` ao portão `audit`; nenhum `include` ficou menor. **Stryker**: `stryker.config.json` e `vitest.stryker.config.mts` sem nenhuma mudança (`thresholds` 100/100/100, `mutate` todo `src/domain`). **Tolerância das imagens**: `playwright.config.ts:18` igual (`maxDiffPixelRatio: 0.001, threshold: 0.2`); o único acréscimo no arquivo é o IP por processo (`x-forwarded-for`, spec 023); nenhum `maxDiffPixels`/`threshold` novo nos testes. CI: nenhum `retries`, `continue-on-error` ou job removido; só jobs novos (`carga`, 3 portões). **Testes apagados**: nenhum arquivo apagado ou renomeado (`git diff --name-status --diff-filter=DR 9c36187 origin/main` vazio); contando `it(`/`test(` e `expect(` em cada um dos 326 arquivos antigos, só `src/components/cash/format.test.ts` diminuiu (7 → 6 testes), e esse teste foi **movido** com as mesmas asserções para `close-warnings.test.ts` (`ef4bf4e`, PR #94). **Imagens**: as 78 foram regravadas em `680541b` (identidade OrderMenu, já conferido em 07/12) e **12 de novo em `92a07db`** (PR #66, "links e texto vermelho pequeno no vermelho escuro", validação 022 C1.1): as 6 de `cardapio-equipe` × 2 motores. Pixel a pixel, cada uma muda só numa faixa de ~148×14 px (o link "Renomear ou apagar", de vermelho para vermelho escuro, como o commit diz), 0,077% a 0,122% dos pixels. Mudança visual esperada. Nota: 6 dessas 12 ficaram abaixo da tolerância de 0,1%, então a imagem sozinha não pegaria essa troca de cor; quem a protege são os testes de cor (`tokens.test.ts`, `primitives.test.tsx`). |
| D1.4 | OK | | **Local: 23 de 23 comandos verdes** (seção 2), inclusive `test:access` e `test:monitoring`, portões novos que não estavam na lista. e2e 50 de 50, telas 1073 de 1073 (Chromium e WebKit), mutação nota 100,00 (3880 mortos, 5 por tempo, 0 sobreviventes, 0 sem cobertura). Os 10 portões deram 100% em linhas, desvios, funções e comandos. O e2e que falhava 3 de 9 em 07/12 (`accessibility.spec.ts:88`) passou: usa `tapAndSave` (PR #71). **CI do main**: `gh api repos/AdemirSchramm1/Sistema_Restaurante/actions/runs?branch=main` → run 51858247964 em `124c058`, `completed success`, 18m52s, **27 de 27 jobs verdes**. O run do `002c417` (#99) aparece `cancelled`: o merge do #100 veio 11 s depois e a fila do main guarda só um run pendente; o código do #99 está no run verde do `124c058`. Desde 07/12 o main ficou vermelho 2 vezes, as duas já corrigidas: `bace9bf` (#83, 2026-12-09 23:55) quebrou o typecheck e 13 jobs porque os testes de validação do #82 usavam a assinatura antiga de `newRestaurant`; o #85 (`4fd85e0`) corrigiu 25 min depois. `3f7a755` (#86, 2026-12-10) falhou `integracao (todos-2)` em `reconciliation-random.test.ts` semente 4 ("cancelar pedido: expected false to be true"), sorteio que dependia da ordem das linhas no banco; corrigido hoje em `51374a0` (#97). Nos 33 runs de push no main desde 07/12: 27 verdes, 4 cancelados pela fila, 2 vermelhos (esses dois). |

## 2. Comandos locais (D1.4)

Hora de início em UTC (as 4 últimas já em 26/12). Integração e portões com `TEST_DATABASE_URL` como na CI; e2e e telas com `pnpm build` limpo (`rm -rf .next`), banco recriado e migrado antes de cada um, e o ambiente do job da CI. Os portões rodaram um depois do outro, na mesma máquina; na CI cada um é um job.

| Comando | Resultado | Tempo | Início | Em 07/12 |
|---|---|---|---|---|
| `pnpm format:check` | OK, "All matched files use Prettier code style!" | 8 s | 22:53 | 11 s |
| `pnpm lint` | OK | 16 s | 22:54 | 19 s |
| `pnpm typecheck` | OK | 13 s | 22:54 | 16 s |
| `pnpm test:unit` | OK, 245 arquivos, 2018 testes | 49 s | 22:54 | 53 s, 1744 testes |
| `pnpm test:integration` | OK, 161 arquivos, 959 testes | 16 min 06 s | 22:55 | 7 min 00 s, 786 testes |
| `pnpm test:menu` | OK, 2291 testes, 100% (57 arquivos) | 5 min 46 s | 23:11 | 3 min 25 s |
| `pnpm test:cash` | OK, 228 testes, 100% | 2 min 28 s | 23:17 | 1 min 31 s |
| `pnpm test:staff` | OK, 311 testes, 100% | 3 min 13 s | 23:19 | 1 min 50 s |
| `pnpm test:billing` | OK, 415 testes, 100% | 4 min 16 s | 23:22 | 2 min 20 s |
| `pnpm test:stock` | OK, 841 testes, 100% | 5 min 14 s | 23:27 | 2 min 41 s |
| `pnpm test:orders` | OK, 1067 testes, 100% (100 arquivos) | 6 min 31 s | 23:32 | 3 min 29 s |
| `pnpm test:audit` | OK, 118 testes, 100% | 39 s | 23:38 | 26 s |
| `pnpm test:comandas` | OK, 188 testes, 100% | 2 min 05 s | 23:39 | 1 min 06 s |
| `pnpm test:access` (a mais) | OK, 284 testes, 100% | 4 min 04 s | 23:41 | não existia |
| `pnpm test:monitoring` (a mais) | OK, 84 testes, 100% | 9 s | 23:43 | não existia |
| `pnpm test:mutation` (todo o domínio, sem dividir) | OK, nota 100,00: 3880 mortos, 5 por tempo, 0 sobreviventes, 0 sem cobertura, 18 com erro de execução | 2 min 38 s | 23:43 | 3 min 13 s |
| `pnpm build` (antes do e2e e das telas) | OK | 29 s | 23:46 | 40 s |
| `pnpm test:e2e` | OK, 50 de 50 | 2 min 15 s | 23:47 | 1 min 49 s, falhou 31 de 32 |
| `pnpm test:screens` (Chromium e WebKit) | OK, 1073 de 1073 | 14 min 32 s | 23:49 | 16 min 12 s, 1055 |

Notas:
- A integração ficou 2,3 vezes mais lenta que em 07/12 (7 → 16 min) com 22% mais testes; os portões, entre 1,5 e 2 vezes. Nesta máquina o banco roda com `fsync` ligado (a CI desliga com `pnpm db:ci-settings` só nos jobs de navegador). Não comparei os dois bancos; como tudo passou e cada job da CI ficou abaixo de 10 min (run 51858247964), não é problema, só um dado.
- Os 18 "erros" da mutação são mutantes que quebram a execução (não contam na nota) em `inventory/product-cost.ts` (13), `inventory/reorder.ts` (2), `ordering/table-name.ts` (2) e `ordering/addon.ts` (1). Esses quatro arquivos não mudaram desde 9c36187 (`git log 9c36187..origin/main -- <arquivos>` vazio), então não é efeito de nada novo.
- `test:unit` sozinho mostra 99,92% de linhas no total; não é régua (a régua por pasta passou), e os portões, que somam a integração, dão 100%.
- Tempos de cada comando: [`saida-tempos.tsv`](../../scripts/validacao/d1-revalidacao-124c058/saida-tempos.tsv). Os registros brutos do axe (uma linha por chamada) ficaram fora do repositório: têm os códigos de QR do banco de teste nas URLs.

## 3. Os 44 arquivos de teste anteriores à comanda alterados em 22bb69f..main (D1.2)

As seis primeiras colunas são as da validação de 07/12, conferidas de novo (`git diff 22bb69f 3eec604 -- <arquivo>`); a última diz o que mudou depois, até `124c058` (`git log --no-merges 3eec604..origin/main -- <arquivo>` e o diff). "Só acréscimo" quer dizer que o diff só tem linhas novas.

| # | Arquivo | Área (spec) | Commits até 3eec604 (PR) | Motivo | Mudou o comportamento testado? | Depois de 3eec604 (até 124c058) |
|---|---|---|---|---|---|---|
| 1 | src/application/authorization-guard.test.ts | guarda de sessão | a10a03c, ce14021 (#46) | ações do tablet da comanda entram na lista de telas públicas | Não (só acréscimo) | 4767c32 (#77), bb38459 (#78), deb503e (#79): ações novas na lista e `withOpenTab` entre as checagens; a lista só cresceu |
| 2 | src/application/ordering/order-input.test.ts | pedidos (009/015) | a10a03c, 73ce453 (#46) | entrada do pedido com a comanda | Não (só acréscimo) | sem mudança |
| 3 | src/components/audit/entry-labels.test.ts | auditoria (019) | a10a03c, 0259a86 (#46) | rótulos da auditoria das comandas | Não (só acréscimo) | sem mudança |
| 4 | src/components/audit/field-labels.test.ts | auditoria (018) | a10a03c, 0259a86 (#46) | idem | Não (só acréscimo) | sem mudança |
| 5 | src/components/billing/format.test.ts | conta (011) | a10a03c, c88bcab (#46) | texto do lugar da comanda | Não (import + testes novos) | sem mudança |
| 6 | src/components/billing/open-tabs.test.tsx | caixa (011) | a10a03c, c88bcab, 0d52993 (#46) | dono da conta no Caixa | Não (só acréscimo) | sem mudança |
| 7 | src/components/billing/payment-form.test.tsx | conta (011) | a10a03c, 890276f (#46) | pagamento da conta da comanda | Não (só acréscimo) | sem mudança |
| 8 | src/components/billing/tab-detail.test.tsx | conta (011) | a10a03c, c88bcab, 0d52993 (#46) | origem do pedido e dono da conta | Não (só acréscimo) | deb503e, 0620b39 (#79): só acréscimo (desconto e cortesia) |
| 9 | src/components/billing/tab-print.test.tsx | conta impressa (011) | a10a03c, c88bcab (#46) | conta impressa da comanda | Não (só acréscimo) | 3b4394d (#79): só acréscimo |
| 10 | src/components/billing/tabs-report.test.tsx | contas fechadas (011) | a10a03c, c88bcab (#46) | coluna da comanda | Não (só acréscimo) | deb503e, 3b4394d (#79): só acréscimo |
| 11 | src/components/billing/view.test.ts | conta (011) | a10a03c, 0d52993 (#46) | visão da conta da comanda | Não (só acréscimo) | deb503e, 0620b39, ea4865f (#79): só acréscimo |
| 12 | src/components/cash/close-result.test.tsx | caixa do dia (014) | a10a03c, 890276f (#46) | comandas abertas no fechamento | Não (só acréscimo) | sem mudança |
| 13 | src/components/cash/format.test.ts | caixa do dia (014) | a10a03c, 890276f (#46) | texto "comandas abertas" | Não (só acréscimo) | ef4bf4e (#94): os 2 testes de aviso de conta aberta **mudaram de arquivo**, com as mesmas asserções, para `close-warnings.test.ts:5-20` |
| 14 | src/components/cash/view.test.ts | caixa do dia (014) | a10a03c, 890276f (#46) | idem | Não (só acréscimo) | 2073970 (#79): só acréscimo |
| 15 | src/components/forms/error-messages.test.ts | mensagens (transversal) | a10a03c, 0259a86, 21f47b9, 85a9cc3 (#46) | mensagens novas da comanda | Não (só acréscimo) | 4767c32 (#77), e28ac9a (#79), b9d0623 (#83): só acréscimo |
| 16 | src/components/layout/app-shell.test.tsx | casco (012) | 6e7c377 (#47); a10a03c, c88bcab (#46); 64274fd (#59) | marca OrderMenu (022); menu Comandas (021); 64274fd só troca "spec 021" por "spec 022" no nome | **Sim, intencional**: "a marca é só o nome do produto" (texto "Sistema Restaurante") virou a logo OrderMenu (`app-shell.test.tsx:100-121`) | bf89747 (#97): só acréscimo |
| 17 | src/components/layout/nav.test.tsx | menu (013) | 6e7c377 (#47); a10a03c, c88bcab (#46); 64274fd (#59) | menu da identidade e item Comandas | Não (só acréscimo) | sem mudança |
| 18 | src/components/movements/movement-table.test.tsx | lançamentos (011) | a10a03c, c88bcab, 0d52993 (#46) | origem do pedido na baixa | Não (só acréscimo) | sem mudança |
| 19 | src/components/ordering/access-timer.test.tsx | celular (009) | a10a03c, 85a9cc3 (#46) | prazo do acesso pela comanda | Não (só acréscimo) | sem mudança |
| 20 | src/components/ordering/cart.test.tsx | carrinho (009/016) | a10a03c, e2fd994 (#46) | carrinho no tablet com a comanda | Não (import + testes novos) | ef4bf4e (#94): só no bloco da comanda (spec 021): espera a leitura que agora chega por `import()` |
| 21 | src/components/ordering/kitchen-board.test.tsx | cozinha (009/012) | 5e352c0 (#47); a10a03c, c88bcab (#46); 64274fd (#59); 54fb5ce (#62) | cores de status do manual (022); origem do pedido (021); aviso de falha de rede (validação 020) | **Sim, intencional**: Recebido/Em preparo/Pronto passam de warning/primary/success para info/warning/success (`kitchen-board.test.tsx:161-182`) | e1e08b6, cafd7db (#65): Em preparo exige `border-l-warning-strong` (contraste 3:1, validação 022 C1.1, mais forte); 6130c6c (#74), ef4bf4e (#94): só acréscimo |
| 22 | src/components/ordering/menu-app.test.tsx | cardápio do celular (009/013) | a10a03c, 40d5c29, 85a9cc3, 8af4844 (#46) | celular pela comanda; destaque da linha do carrinho | Não (só acréscimo) | 6130c6c (#74): só acréscimo |
| 23 | src/components/ordering/ready-list.test.tsx | garçom (010) | a10a03c, c88bcab (#46); 54fb5ce (#62) | origem do pedido; aviso de falha de rede | Não (só acréscimo) | 6130c6c (#74), ef4bf4e (#94): import e acréscimo |
| 24 | src/components/ordering/tablet-shell.test.tsx | tablet (016) | a10a03c, e2fd994 (#46) | etapa da comanda no tablet | Não (import + testes novos) | b9d0623 (#83), ef4bf4e (#94): só no bloco da comanda |
| 25 | src/components/sales/sales-report.test.tsx | vendas (014) | a10a03c, 890276f (#46) | vendas por comanda | Não (só acréscimo) | sem mudança |
| 26 | src/components/sales/view.test.ts | vendas (014) | a10a03c, 890276f (#46) | idem | Não (só acréscimo) | sem mudança |
| 27 | src/components/staff-ordering/table-grid.test.tsx | Lançar pedido (015) | a10a03c, c5ef5a8 (#46) | grade com a etapa da comanda | Não (só acréscimo) | sem mudança |
| 28 | src/components/staff-ordering/table-orders.test.tsx | Pedidos da mesa (015) | a10a03c, c5ef5a8 (#46) | pedidos por comanda | Não (só acréscimo) | ef4bf4e (#94): só no bloco da comanda (contas desenhadas no servidor) |
| 29 | src/components/staff-ordering/table-screen.test.tsx | Lançar pedido (015) | a10a03c, c5ef5a8 (#46) | garçom lança na comanda | Não (só acréscimo) | b9d0623 (#83), 582e855, eea16e6 (#69), ef4bf4e (#94): só no bloco da comanda e acréscimos |
| 30 | src/components/ui/primitives.test.tsx | tema (012) | 6e7c377, 4ea4750 (#47); 64274fd (#59) | hover e link no vermelho do manual (022) | **Sim, intencional**: o TextLink deixou de ter `text-primary`; a asserção saiu (`primitives.test.tsx:115-120`) e voltou mais forte em teste novo (`:123`, exige `text-primary-soft-foreground` e proíbe `text-primary`) | sem mudança |
| 31 | src/components/ui/tokens.test.ts | tema (012) | 6e7c377 (#47); 64274fd (#59) | paleta do manual OrderMenu e contrastes novos | Não (só acréscimo de pares de contraste) | e1e08b6 (#65): só acréscimo (par de contraste) |
| 32 | src/domain/access/permissions.test.ts | permissões (transversal) | a10a03c (#46) | permissões das comandas | Não (só acréscimo) | d968989 (#91), e28ac9a (#79): só acréscimo |
| 33 | src/domain/ordering/staff-request.test.ts | Lançar pedido (015) | a10a03c, d1e8876 (#46) | garçom lança na comanda | Não (só acréscimo) | sem mudança |
| 34 | tests/e2e/accessibility.spec.ts | acessibilidade (009 a 016) | 2849d12 (#49) | restaurante novo nasce em Comanda; cenários de mesa trocam o modo antes | Não (só preparo: `useTableTabs` nas linhas 94 e 191) | 4139b1e (#71): `tapAndSave` espera o servidor (corrige o Problema 1 de 07/12); 2bbe3bf (#72): 5 telas novas no axe; bb38459 (#78), b9d0623 (#83): telas da 025 e `useTabMode(page, "TABLE")` |
| 35 | tests/e2e/billing.spec.ts | conta (011) | 2849d12 (#49); cb760c2 (#58) | idem; título da aba "Conta · OrderMenu" | Não (preparo na linha 57; asserção nova e mais forte na linha 171) | b9d0623 (#83): `useTabMode(page, "TABLE")` no lugar de `useTableTabs` |
| 36 | tests/e2e/cash.spec.ts | caixa do dia (014) | 2849d12 (#49) | idem | Não (só preparo, linha 46) | b9d0623 (#83): idem |
| 37 | tests/e2e/ordering.spec.ts | pedidos (009/010) | 2849d12 (#49) | idem | Não (só preparo, linhas 25, 223, 262) | b9d0623 (#83): idem |
| 38 | tests/e2e/staff-ordering.spec.ts | Lançar pedido (015) | 2849d12 (#49) | idem | Não (só preparo, linha 34) | b9d0623 (#83): idem |
| 39 | tests/integration/ordering/tablet-repository.test.ts | tablet (016) | 20c3e6d (#60) | checagem do tablet numa consulta só (CI estourava 200 ms) | Não no comportamento: o sinal de vida continua no máximo 1 vez por minuto; a função testada mudou de `touch` para `tabletCheck`, e o teste ganhou "nunca grava no acesso encerrado" e um teste novo (`:74-118`) | b9d0623 (#83): `newRestaurant(env, "TABLE")` declarado |
| 40 | tests/integration/performance/screen-stamp.test.ts | carimbo das telas (020) | f75f780 (#64) | carimbo muda com mesas, turno, taxa e cardápio | Não (só acréscimo) | b9d0623 (#83): modo declarado; eea16e6 (#69): só acréscimo |
| 41 | tests/integration/performance/tablet-status.test.ts | tablet (016) | d593988 (#60) | checagem faz 4 idas ao banco | Não (só acréscimo; o teste de 60 tablets em menos de 200 ms ficou igual) | b9d0623 (#83): modo declarado |
| 42 | tests/integration/performance/tenant-tx.test.ts | transação (020) | a2972a1 (#61) | conexão derrubada não vira erro solto | Não (import + teste novo) | c5a32bb (#68): o teste da conexão derrubada virou 3 casos (meio da consulta, entre consultas, antes do commit) e passou a exigir que o gravado seja desfeito e a conexão seja outra (mais forte); b9d0623 (#83): modo declarado |
| 43 | tests/integration/sign-up-restaurant.test.ts | cadastro (001/002) | b840a6c, 2849d12 (#49) | restaurante novo nasce em Comanda | **Sim, intencional**: a asserção agora exige `tab_mode: "CARD"` (`sign-up-restaurant.test.ts:24-28`), decisão do dono de 2026-12-04 | 7b9c0bd, f999036 (#80): só acréscimo (import do `vi`) |
| 44 | tests/screens/layout.spec.ts | asserções de tela (013) | 64b3700 (#52); 31d8458 (#54) | o axe espera o título; folhas de QR cabem no celular | Não (só acréscimo) | sem mudança |

## 4. Os outros 99 arquivos antigos alterados depois de 3eec604 (D1.2, complemento)

Contando de novo em 22bb69f..124c058, os arquivos de teste que já existiam em 22bb69f e mudaram são **143**: os 44 acima e 99 que só mudaram depois de 3eec604 (PRs #65 a #100). Lista completa, com commit, PR e linhas: [outros 99](2026-12-25-d1-revalidacao-outros-99.md). Resumo:

- **8 só ganharam testes** (nenhuma linha removida).
- **83 só ganharam o modo de conta declarado e imports** (PR #83, `b9d0623`): as linhas removidas são todas `newRestaurant(env)`, `seedMenu(...)` ou `useTableTabs`, trocadas por `newRestaurant(env, "TABLE")` (328 vezes, todas `"TABLE"`, que era o modo que o harness já punha desde o PR #49), `seedMenu(..., { tabMode: "TABLE" })` e `useTabMode(page, "TABLE")`. O comportamento testado é o mesmo. A diferença: o `useTableTabs` antigo exigia "Modo de agora: Comanda" antes de trocar; o `useTabMode` aceita qualquer um. O padrão Comanda do cadastro continua protegido em `tests/integration/sign-up-restaurant.test.ts:29` (`tab_mode: "CARD"`).
- **8 mudaram asserção ou preparo, todos com motivo no commit:**
  - `tests/integration/cash/reconciliation-random.test.ts` (`51374a0`, #97): as consultas do sorteio ganharam `order by` e um caso com o planejador por índice; as asserções de dinheiro são as mesmas. Era a causa do main vermelho de 10/12.
  - `tests/screens/operations.spec.ts` (`69af80f`, #76): a cozinha usa `tapAndSave` (espera o servidor) antes de abrir o garçom; `deb503e` (#79) só acrescenta.
  - `tests/integration/menu/photo-route.test.ts` (`ef4bf4e`, #94): a resposta de erro ganhou `message`; a asserção agora exige código **e** mensagem (mais forte).
  - `src/components/menu/upload-photo.test.ts`, `photo-field.test.tsx`, `new-product-form.test.tsx`, `appearance-form.test.tsx` (`ef4bf4e`, #94): o cliente usa a mensagem pronta do servidor (o catálogo de mensagens saiu do navegador, B8.1); mesmos cenários. Mudou um comportamento, de propósito: um 400 sem mensagem agora vira "falha de envio" (`upload-photo.test.ts`, caso novo `[400, {code: "FORBIDDEN"}]`).
  - `src/components/ui/link.test.tsx` (`058b0fd`, #96): o falso `next/link` passa `target` e `onClick` para o teste novo do menu sem internet.

## 5. Problemas

### Problema 1 (D1.1, Melhoria): o axe da tela Monitoramento não espera o título

**O que acontece.** `tests/e2e/monitoring.spec.ts:35-36` chama `new AxeBuilder({ page }).withTags(...).analyze()` direto, logo depois de tocar "Gerar erro de teste" (uma Server Action). Os outros quatro e2e e as telas passam por um `seriousViolations` que espera o título (`accessibility.spec.ts:23`, `cash.spec.ts:11`, `comandas.spec.ts:25`, `discounts.spec.ts:8`, `tests/screens/fixtures.ts:117-119`). Foi exatamente na resposta de uma Server Action que o PR #52 viu o `<title>` chegar depois do conteúdo e o axe acusar `document-title` às vezes. Nesta execução o título estava lá (registro do axe: `/equipe/monitoramento`, título "Monitoramento · OrderMenu"), então é risco de falha esporádica, não falha vista. Veio com a spec 027 (`d968989`, PR #91, 2026-12-10).

**Como reproduzir.** `git grep -n "new AxeBuilder" origin/main -- tests`: são 6 lugares; 5 estão dentro de uma função que espera o título, o de `monitoring.spec.ts:35` não.

**Correção proposta** (PR só de teste): pôr `await expect(page).toHaveTitle(/\S/)` antes do axe nessa linha, ou usar o mesmo `seriousViolations` dos outros e2e. Para não acontecer de novo, dá para tirar as quatro cópias de `seriousViolations` dos e2e e deixar uma só num helper.

### Problema 2 (D1.2, Melhoria): sobrou uma frase da spec 021 prometendo "sem edição"

**O que acontece.** O PR #73 corrigiu a FR-002 (`specs/021-comanda-individual/spec.md:255`), a SC-004 (`spec.md:316`) e a `tasks.md:13`, mas o cenário 5 da US1, `spec.md:69`, ainda diz: "No modo "Conta por mesa" nada muda: todos os testes das specs 009 a 020 passam sem edição." Desde então os testes antigos mudaram mais (o modo declarado em 83 arquivos, PR #83), e a própria FR-002 já explica isso.

**Como reproduzir.** `grep -n "sem edição" specs/021-comanda-individual/spec.md` → linha 69.

**Correção proposta** (PR só de docs): trocar por "os testes das specs 009 a 020 passam sem mudar asserção por causa da comanda; as exceções estão na FR-002", como na SC-004.

## 6. O que mudou desde 07/12

- Os três problemas de 07/12 estão resolvidos: o e2e da cozinha espera o servidor (PR #71; 50 de 50 aqui), as 5 telas sem axe entraram (PR #72; o registro mostra todas) e a spec 021 foi corrigida (PR #73, com a sobra do Problema 2).
- O PR #75 resolveu a imagem escura do cardápio que oscilava; o #76 levou o `tapAndSave` para os testes de tela; o #97 tirou a dependência da ordem das linhas do teste sorteado do caixa.
- Testes: unidade 1744 → 2018, integração 786 → 959, e2e 32 → 50, telas 1055 → 1073, mutantes mortos 3591 → 3880. Portões novos: `test:access` (spec 026) e `test:monitoring` (spec 027), os dois com 100% e na CI.
- Novidade deste relatório: o D1.1 foi conferido **na execução** (o observador do axe), não só lendo o código.

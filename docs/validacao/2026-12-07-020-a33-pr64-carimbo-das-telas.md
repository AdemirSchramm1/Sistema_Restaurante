# Validação A3.3: o carimbo das telas depois do PR #64

**Data:** 07/12/2026. **Versão:** main `c01af24` (já tem o #63 e o #64). **Só validação:** nenhum código
do repositório foi alterado.

**Como foi feito:** banco local (Docker, Postgres 17) com os dados de exemplo (`db:seed` da branch
017, com `tab_mode = TABLE` só durante o seed), app em produção (`pnpm build` + `pnpm start`),
gerente logado. Cada teste usa **duas abas de verdade** (Chromium do Playwright, cada aba no seu
contexto, as duas `visible`): a aba A muda pela tela do app, a aba B fica parada e é observada. O
relógio começa quando a aba A confirma a mudança. Em cada aba B ficam registrados os carimbos
(`/api/tela/carimbo`) e as atualizações inteiras, para saber **quem** trouxe a mudança: o carimbo
ou a atualização inteira de 60 s. Antes de cada mudança, 15 s de espera para passar a primeira
atualização inteira da aba.

Scripts e dados em [`validacao-a33-pr64/`](../../scripts/validacao/020-a33-pr64/).

**Resumo:** os 6 itens pedidos passam (OK). Tudo o que o #64 prometeu aparece na outra aba em 2 a
7 s, sempre pelo carimbo (ciclo de 5 ou 10 s). O inventário achou 3 coisas que a tela mostra e o
carimbo ainda não vê (todas **Melhoria**, nenhuma deixa dado errado gravado) e uma leitura sem
índice no carimbo do Caixa que já existia antes do #64 (**Melhoria**).

## 1. Tabela

| ID | Status | Gravidade | Evidência e notas |
|---|---|---|---|
| A3.3.1 | OK | | `t1.mjs`. **Renomear a Mesa 3 → "Varanda"** (tem conta aberta e pedido na cozinha): apareceu no Lançar (lista) em 3,9 s, Caixa 4,0 s, conta 4,3 s, mesa do Lançar 4,5 s e Cozinha 4,8 s. **Mesa 4 → "Terraço"** (pedido pronto): Garçom 2,0 s, Lançar 6,0 s, Caixa 6,1 s. **Inativar a mesa "Quintal"** (sem conta): sumiu do Lançar em 6,7 s. **Inativar a "Terraço" com conta aberta:** sumiu do Lançar em 4,9 s; o Caixa continua mostrando a conta (certo: a conta segue aberta). Em todos os casos o carimbo mudou na 1ª pergunta depois da mudança e a tela inteira veio logo em seguida (mesmo segundo); resposta de 44 bytes. Antes do #64 eram 14,6 a 24,5 s (até 70 s). Nota fora do escopo: o app deixa inativar mesa com conta aberta, sem aviso. |
| A3.3.2 | OK | | `t2.mjs`, aba B na conta da Mesa Varanda. Caixa fechado: aviso "Abra o caixa antes de receber." e botão "Lançar pagamento" desligado. **Abrir o turno** na aba A: a conta liberou em 4,7 s (aviso sumiu, botão ligado). **Fechar o turno** (contagem + fechar): bloqueou de novo em 4,7 s (aviso de volta, botão desligado). Nos dois, o carimbo mudou na 1ª pergunta. Sangria com o turno aberto **não** muda o carimbo da conta (por desenho, a conta só olha "tem turno aberto"). |
| A3.3.3 | OK | | `t3.mjs`, abas A e B no Caixa, aba C numa conta. Taxa 10 → 12% na aba A: o formulário da aba B mostrou 12 e a versão nova (3 → 4) em 4,6 s. A aba B então salvou 10% **sem** "mudou em outra tela" (versão 5 no banco): o erro do achado original sumiu. **Conta:** o carimbo mudou em 4,8 s e a conta se atualizou, mas o texto ficou igual ao de antes, o que está certo: a taxa vale só "para as contas que abrirem depois" (`serviceRate` da conta é guardado na abertura). Ou seja, na conta a taxa do restaurante só causa uma atualização a mais, inofensiva. |
| A3.3.4 | OK | | `t4.mjs`, aba B na mesa do Lançar (Cardápio), aba A no produto Pudim de leite. **Esgotar:** "Esgotado hoje" apareceu em 4,8 s. **Disponível de novo:** voltou o "Adicionar" em 5,4 s. **Preço** 16,90 → 17,40: 5,6 s. **Inativar (esconder):** sumiu do cardápio em 5,4 s. **Reativar (mostrar):** voltou em 5,5 s. **Preço de volta** 16,90: 5,6 s. Todos pelo carimbo. Extra (`inv.mjs`): mudar a receita (versão 2 da receita) e renomear o produto também mudam o carimbo do Lançar; "Pedidos da mesa" mostrou o nome novo em 3,9 s (`inv2.mjs`). |
| A3.3.5 | Problema | Melhoria | Inventário na seção 2. Três coisas que a tela mostra e o carimbo não vê, medidas: (a) **nome do produto nos pedidos abertos** na Cozinha, no Garçom e na conta: nome novo só em 53 s, 53 s e 64 s (atualização inteira); (b) **item (ou preparo) inativado** que tira um adicional do Lançar: o "Bacon extra" ficou no cardápio 63,6 s; o garçom que o escolheu nesse tempo recebeu no envio "Bacon extra não está mais disponível." (nada errado é gravado); com o painel do produto aberto, a lista velha fica até fechar e abrir o painel (mais de 90 s); (c) **lista "Esgotado hoje" da cozinha** (nome, prato novo, inativado, sem preço): o carimbo da cozinha não mudou ao inativar um prato. Pior caso de cada um: 65 s nas telas de 5 s (Cozinha, Garçom), 70 s nas de 10 s (Lançar, Caixa, conta). |
| A3.3.6 | OK | Melhoria (nota) | **1 consulta:** log do Postgres (`log_statement = all`) de uma pergunta de cada tela: sessão, `app_membership_for_user`, `begin; set_config`, **uma** `select md5(…)` e `commit`, igual para as 5 telas. **Tamanho:** 44 bytes nas 5 telas (curl) e em todas as perguntas das abas observadas (md5 tem sempre 32 caracteres). **Índice**, com volume (`a32-data.sql`, `a32-hist.sql`, `hist-cash.sql`: 129 mil pedidos, 19 mil contas, 302 contas abertas, 18,8 mil pagamentos, 5,6 mil pagamentos tirados, 1.067 turnos, 29,9 mil sangrias, 3 mil sangrias tiradas), `EXPLAIN ANALYZE` como `app_login` com o RLS: tudo o que cresce com o histórico (pedidos, contas, pagamentos, turnos, sangrias) é lido por índice. As partes novas do #64 leem o cadastro inteiro do restaurante (mesas, produtos, seções, adicionais, a linha do restaurante); com um restaurante só no banco o planejador escolhe `Seq Scan` nessas tabelas pequenas. Isso não cresce com o tempo, só com o cadastro, e `uuid_eq` é `leakproof` (o RLS não atrapalha a estimativa, ao contrário do `enum_eq` da A3.2). **Uma leitura cresce com o histórico:** `Seq Scan on cash_entry_removals` (todas as 3.036 sangrias tiradas, 1,4 ms) no carimbo do Caixa; já existia antes do #64 (`openCash`). **Custo do #64:** mesmo volume, 3 rodadas, `zz-stamp-before64.ts` (repositório de `bb43b60`) contra o main: cozinha 0,65-1,2 → 0,75-0,82 ms; garçom 0,3-0,6 → 0,37-0,45; Lançar 3,6-3,8 → 4,1-4,2; caixa 5,3-6,0 → 6,0-7,1; conta 0,08-0,14 → 0,22-0,24 ms. Pelo HTTP local, mediana de 15: cozinha 11 ms, garçom 7, Lançar 14, Caixa 16, conta 11. O teste do repositório `screen-stamp.test.ts` passou (9 de 9). |

**Não verificado:** latência real em produção (sem deploy); vários restaurantes no mesmo banco
(com só um, o planejador lê as tabelas de cadastro inteiras, o que é o certo nesse tamanho; com
milhares de restaurantes ele deveria usar `dining_tables_restaurant`, `recipes_menu_order` e os
outros índices por `restaurant_id`, mas não medi); trocar o nome de uma pessoa (nenhuma tela do app
faz isso).

## 2. Inventário: o que cada tela com carimbo mostra e o que muda o carimbo

Legenda: **sim** = muda o carimbo (medido ou pelo teste do repositório); **não** = não muda. O tempo
errado de quem não muda é o da atualização inteira: até **65 s** nas telas de 5 s e até **70 s**
nas de 10 s (60 s + um ciclo). "Medido" é o tempo visto nesta validação.

### Cozinha (5 s; carimbo: pedidos em aberto + atrasados, esgotados, mesas)

| O que mostra | Muda o carimbo? | Tempo errado | Importa? |
|---|---|---|---|
| Pedidos recebidos, em preparo e prontos; entrar, mudar de etapa, cancelar | sim | 2 s (A3.4) | |
| Atrasado (20 min) | sim (`lateBefore`) | ciclo | |
| Nome da mesa | sim | 4,8 s medido | |
| Número da comanda, tablet, observação, adicionais e retiradas do pedido | não precisa: gravados no pedido e não mudam | | |
| **Nome do produto nas linhas do pedido** (vem do cadastro, `recipes.name`) | **não** | até 65 s (53 s medido) | Pouco: o prato é o mesmo, só o nome muda; renomear com pedido aberto é raro |
| Quem lançou (nome da pessoa) | não | até 65 s | Não: o app não tem tela para trocar o nome |
| Lista "Esgotado hoje": esgotar e voltar | sim | ciclo | |
| **Lista "Esgotado hoje": nome, prato novo, inativado, sem preço** | **não** | até 65 s | Pouco: só a lista de botões fica velha por um minuto |
| Esgotado que volta sozinho à meia-noite | não | até 65 s depois da meia-noite | Não |

### Garçom (5 s; carimbo: pedidos em aberto, mesas)

| O que mostra | Muda o carimbo? | Tempo errado | Importa? |
|---|---|---|---|
| Pedidos prontos, entregar, cancelar | sim | ciclo | |
| Nome da mesa | sim | 2,0 s medido | |
| **Nome do produto nas linhas** | **não** | até 65 s (53 s medido) | Pouco (como na Cozinha) |
| Quem lançou / "Só os meus" | não | até 65 s | Não (sem tela para trocar nome; "Só os meus" filtra pelo id) |

### Lançar pedido: lista de mesas e mesa (10 s; carimbo: pedidos, contas abertas, esgotados, restaurante, mesas, cardápio)

| O que mostra | Muda o carimbo? | Tempo errado | Importa? |
|---|---|---|---|
| Mesas (nome, criada, inativada), conta aberta e total, prontos por mesa | sim | 3,9-6,7 s medido | |
| "Recebendo pedidos pelo QR" e modo de conta | sim (versão do restaurante; `inv.mjs`) | ciclo | |
| Produto: preço, nome, ativo, esgotado, seção, ordem, foto, descrição, receita, quadro adicionar e tirar | sim | 3,9-5,6 s medido | |
| Seções e adicionais (preço, nome, ativo) | sim (versão das seções e dos adicionais) | ciclo | |
| **Adicional que sai porque o item ou o preparo dele foi inativado** | **não** (`items.active` e preparos não entram) | até 70 s (63,6 s medido); com o painel do produto aberto, até fechar o painel | Pouco: o envio recusa com "Bacon extra não está mais disponível."; nada errado é gravado |
| Adicional que volta quando o item é reativado | não | até 70 s | Não: só demora a oferecer |
| Pedidos da mesa (nome do produto, situação, cancelar, entregar) | sim | 3,9 s medido | |

### Caixa (10 s; carimbo: contas abertas e pedidos delas, pagamentos e tirados, turno com sangrias, restaurante, mesas)

| O que mostra | Muda o carimbo? | Tempo errado | Importa? |
|---|---|---|---|
| Contas abertas: mesa ou comanda, total, pedidos não entregues | sim | 4,0-6,1 s medido (nome da mesa) | |
| Situação do caixa: aberto/fechado, quem abriu, esperado na gaveta | sim | ciclo | |
| Sangrias e reforços do turno, tirar | sim (`inv.mjs`: sangria mudou o carimbo) | ciclo | |
| Taxa de serviço do restaurante (valor e versão do formulário) | sim | 4,6 s medido | |
| Modo Mesa ou Comanda | sim (versão do restaurante) | ciclo | |
| Comanda inativada ou QR trocado | não | | Não: o Caixa não mostra isso (já visto na A3.3 original) |
| Botões que dependem do papel (ganhar permissão) | não | até 70 s | Não: perder acesso é imediato (o carimbo responde 403 e a tela se atualiza inteira) |
| "Há 3 min", "aberto há X h" | não precisa (hora) | | |

### Conta (10 s; carimbo: a conta com pedidos e pagamentos, restaurante, turno aberto, mesas)

| O que mostra | Muda o carimbo? | Tempo errado | Importa? |
|---|---|---|---|
| Situação, total, taxa da conta, pagamentos, tirados, pedidos e situação deles | sim | ciclo | |
| Turno aberto ou não (pagamento liberado ou bloqueado) | sim | 4,7 s medido | |
| Nome da mesa | sim | 4,3 s medido | |
| Taxa do restaurante | sim, mas a tela não depende dela (a conta guarda a sua) | | Não: uma atualização a mais |
| **Nome do produto nas linhas dos pedidos** | **não** | até 70 s (64 s medido) | Pouco |
| Nomes de quem lançou e recebeu | não | até 70 s | Não (sem tela para trocar nome) |

## 3. O que sugiro (sem PR aberto)

Nenhum dos três casos deixa dado errado gravado; todos se corrigem sozinhos em até 70 s. Se quiser
fechar, um PR pequeno com teste primeiro em `screen-stamp.test.ts`:

1. **Nome do produto na Cozinha, Garçom e conta:** somar ao carimbo dessas telas a soma das versões
   dos produtos que estão nos pedidos em aberto (ou, mais simples, a mesma parte `menu` só com
   `id.version` dos pratos). Custo: igual ao do Lançar.
2. **Adicional cujo item ou preparo foi inativado:** no carimbo do Lançar, incluir `active` do item
   ou preparo de cada adicional (junção pelo `item_id`/`sub_recipe_id` dos adicionais, que são
   poucos). E, no painel do produto aberto, usar os adicionais da tela nova quando ela chega.
3. **Lista "Esgotado hoje" da cozinha:** pôr no carimbo da cozinha a parte `menu` (só id, versão e
   ativo dos pratos).
4. **Sangrias tiradas no carimbo do Caixa** (já existia antes do #64): contar as tiradas por
   sangria do turno (`cross join lateral` ou `exists` pelo índice `cash_entry_removals_entry`),
   como já é feito com os pagamentos. Hoje lê todas as tiradas do histórico (1,4 ms com 3 mil).
   E ajustar a frase "uma consulta só por índice" da regra 12 de `docs/sistema/04-desempenho.md`:
   as tabelas de cadastro são lidas inteiras (do restaurante), o que é o esperado.

Minha recomendação: os itens 2 e 4 valem um PR juntos (o 2 é o único em que a pessoa pode tentar
algo que vai ser recusado; o 4 cresce com o tempo). Os itens 1 e 3 podem ficar como estão.

## 4. Como reproduzir

1. `dockerd`, `pnpm db:up`, `pnpm db:migrate`, `pnpm db:dev-login`; seed da 017 com
   `alter table restaurants alter column tab_mode set default 'TABLE'` durante o seed (voltar para
   `CARD` depois); `pnpm build && pnpm start`.
2. `node scripts/perf/seed-cookie.mjs MANAGER > /tmp/cookie.txt`.
3. Scripts em `scripts/validacao/020-a33-pr64/` (ids de mesa, conta e produto estão no topo de cada um; trocar
   pelos do seu banco): `setup.mjs` (abre as contas das mesas 3 e 4), `t1.mjs` a `t4.mjs` (itens 1 a
   4), `inv*.mjs` (inventário), `zz-a33-explain*.mts` e `zz-stamp-before64.ts` na raiz do repositório
   para o item 6 (`npx tsx zz-a33-explain.mts <id da conta>`; `FULL=1` mostra o plano).
4. Volume: `a32-data.sql`, `a32-hist.sql` e `hist-cash.sql` (`psql -f`).

# Operação: backup, restauração e simulado

Como não perder dados do banco de produção (Neon, [ADR 0002](adr/0002-postgres-neon.md)) e como
voltar atrás quando algo der errado. Escrito em 2026-12-10, antes do primeiro deploy, com a
documentação do Neon consultada no mesmo dia (links em cada seção). Os limites dos planos mudam:
confira as páginas citadas antes de decidir.

Resumo:

| Camada | O que guarda | Por quanto tempo | Onde |
|---|---|---|---|
| Histórico do Neon (restauração instantânea) | Todo o banco, minuto a minuto | 7 dias (plano Launch) | Neon |
| `pg_dump` diário cifrado | Foto do banco às 03:00 | 35 dias (diários) e 12 meses (o do dia 1) | Cloudflare R2, fora do Neon |
| Simulado de restauração | Prova de que os dois funcionam | Todo dia 1, e depois de mudança grande | GitHub Actions ou notebook |

Horários: o Neon e o banco usam UTC. Brasília é UTC−3 o ano todo (sem horário de verão desde
2019): 14:32 em Brasília = `17:32Z`.

## 1. Quanto histórico o plano guarda

Planos do Neon em 2026-12-10 ([Plans](https://neon.com/docs/introduction/limits),
[History window](https://neon.com/docs/postgres/backup-restore/history-window)):

| | Free | **Launch (recomendado)** | Scale |
|---|---|---|---|
| Janela de histórico | 6 horas (até 1 GB de mudanças) | padrão 1 dia, **máximo 7 dias** | padrão 1 dia, máximo 30 dias |
| Preço do histórico | grátis | US$ 0,20/GB-mês | US$ 0,20/GB-mês |
| Armazenamento | 1 GB por projeto | US$ 0,35/GB-mês | US$ 0,35/GB-mês |
| Compute | 100 CU-hora/mês, até 2 CU | US$ 0,106/CU-hora, até 16 CU | US$ 0,222/CU-hora, até 56 CU |
| Branches incluídas | 10 por projeto | 10 por projeto (extra US$ 1,50/mês) | 25 por projeto |
| Branch protegida | não | sim | sim |
| Snapshots manuais | 1 | 100 (US$ 0,09/GB-mês) | 100 |
| SLA de disponibilidade | não | não | sim |
| Mínimo mensal | US$ 0 | sem mínimo | sem mínimo |

**Escolha: Launch com a janela em 7 dias.**

- Free não serve para produção: 6 horas de histórico. Um erro feito no jantar e percebido na manhã
  seguinte já está fora da janela, e o compute de 100 CU-hora acaba no meio do mês.
- Launch cobre o caso comum (erro percebido em até uma semana) por poucos centavos de histórico,
  com o banco ainda pequeno (bem menos de 1 GB). O custo que pesa é o compute: um compute de 0,25 CU
  ligado o mês todo dá cerca de 0,25 × 730 × 0,106 ≈ US$ 19; com o "scale to zero" (desliga depois
  de 5 minutos parado) fica menor na madrugada.
- Scale dobra o preço do compute para ter 30 dias e SLA. O `pg_dump` diário (seção 3) já cobre
  erros percebidos depois de 7 dias, por 35 dias e, no do dia 1, por 12 meses. Reavaliar quando o
  sistema tiver contrato com SLA para restaurantes pagantes.

Ajuste depois de criar o projeto (feito uma vez, por quem é Admin):

1. Console do Neon > projeto > **Settings > Postgres > History window**: 7 dias > **Save**. Ou pela
   API: `PATCH /projects/{project_id}` com `"history_retention_seconds": 604800`.
2. **Branches** > branch de produção > **Set as protected**. Branch protegida não pode ser apagada
   nem resetada ([Branches](https://neon.com/docs/manage/branches)).
3. Integração com a Vercel: prefira a **gerenciada pelo Neon** (conta e cobrança no Neon). Na
   gerenciada pela Vercel, as branches de preview só somem quando a Vercel apaga o deploy, o que
   pode levar meses ([Vercel overview](https://neon.com/docs/guides/vercel-overview)), e cada branch
   além de 10 custa US$ 1,50/mês.

## 2. Restaurar o banco inteiro a um minuto antes de um erro

Fonte: [Branch restore](https://neon.com/docs/postgres/backup-restore/branch-restore) e
[CLI branches](https://neon.com/docs/cli/branches).

> **Atenção: o banco é de todos os restaurantes.** Restaurar a branch de produção volta **todos**
> eles ao ponto escolhido; o que qualquer restaurante lançou depois disso sai do banco (fica guardado
> na branch de backup, passo 5). Use só para erro que atingiu o banco todo: migração errada, comando
> que apagou ou alterou muitas linhas de vários restaurantes. Erro de um restaurante ou de uma
> tabela vai pela seção 3.

1. **Ache a hora do erro, em UTC.** Fontes: o relatório de auditoria do sistema (`audit_log`,
   coluna `occurred_at`), os logs da Vercel, a hora do deploy ou da migração. Escolha **um minuto
   antes** do erro. Exemplo: erro às 14:32 em Brasília → ponto `2026-12-10T17:31:00Z`.
2. **Confirme que o ponto está bom, sem mexer em nada.** Crie uma branch de conferência no ponto e
   olhe os dados nela:

   ```sh
   neon branches create --name conferir-20261210 --parent 2026-12-10T17:31:00Z
   neon connection-string conferir-20261210
   psql "<url que o comando acima imprimiu>" -c "select count(*) from orders"
   ```

   No Console, o mesmo pela tela de restauração: a prévia ("Time Travel Assist") roda consultas só
   de leitura no ponto escolhido antes de confirmar. Apague a branch de conferência no fim
   (`neon branches delete conferir-20261210`).
3. **Se o erro veio com um deploy**, volte primeiro o app na Vercel (Deployments > deploy anterior >
   **Instant Rollback**). O banco restaurado volta também o esquema; se uma migração entrou depois
   do ponto, o código novo não roda no banco antigo. A migração refeita entra de novo pelo caminho
   normal (`pnpm db:migrate`), com a correção.
4. **Avise os restaurantes.** As conexões caem por alguns segundos e o que foi lançado depois do
   ponto some da tela.
5. **Restaure.**
   - Console: branch de produção > **Backup & Restore** > **Restore from history** > aba **From
     history** > escolha data e hora (ou LSN) > **Next** > confira > **Restore**.
   - CLI (o `--preserve-under-name` é obrigatório e guarda o estado de agora numa branch nova):

     ```sh
     neon branches restore production ^self@2026-12-10T17:31:00Z \
       --preserve-under-name production_antes_restauracao_20261210
     ```

   A restauração leva segundos, sobrescreve tudo (não mistura) e **não muda a URL de conexão**: o app
   volta a conectar sozinho.
6. **Confira.** Rode as checagens do simulado na produção e na branch de backup com o corte no ponto
   (`pnpm ops:conferir-backup --restaurado <url da branch de backup> --corte 2026-12-10T17:26:00Z`,
   com `PRODUCTION_CHECK_URL` na produção): os totais até o corte têm de bater e o saldo do estoque
   tem de bater com o livro.
7. **Recupere o que era bom e ficou depois do ponto.** Os lançamentos certos feitos entre o ponto e
   a restauração estão na branch `production_antes_restauracao_...`. Traga-os pelo procedimento da
   seção 3 (só os que faltam, restaurante por restaurante). Apague a branch de backup só depois.
8. **Registre** na tabela da seção 7: data, ponto, motivo, quem fez, quem conferiu.

## 3. Restaurar só uma tabela ou um restaurante

Todo dado de negócio tem `restaurant_id` ([ADR 0004](adr/0004-rls-tenant.md)). Para devolver os
dados de um restaurante (ou uma tabela) sem mexer nos outros: crie uma branch no ponto, copie de lá
só as linhas do restaurante e grave na produção, numa transação, com o papel dono das tabelas (o
das migrações, que não passa pelo RLS).

### 3.1 Antes: o que pode e o que não pode

O banco protege o histórico com gatilhos ([constituição](../../.specify/memory/constitution.md),
princípio III). Isso decide o que a restauração parcial faz:

- **Tabelas só de inserção** (não aceitam `UPDATE` nem `DELETE`): `audit_log`, `stock_movements`,
  `orders` (só muda o status), `order_lines`, `order_line_addons`, `order_line_removals`,
  `order_status_events`, `table_tabs`, `tab_events`, `tab_payments`, `tab_payment_removals`,
  `tab_cards`, `cash_sessions` (fechado não muda), `cash_entries`, `cash_entry_removals`,
  `cash_counts`, `recipe_versions`, `recipe_lines`, `menu_accesses`, `exception_reviews`.
  - Linha que **sumiu**: volta com `insert ... on conflict (id) do nothing`.
  - Linha **errada** lançada depois do ponto: **não se apaga**. Corrige-se pelo sistema, com estorno,
    acerto, remoção de pagamento ou cancelamento, como no dia a dia.
- **Tabelas editáveis** (`items`, `recipes`, `suppliers`, `supplier_items`, `dining_tables`,
  `menu_sections`, `addons`, `item_groups`, `item_subgroups`, `memberships`, `restaurants` etc.):
  a linha antiga volta por cima da atual, com `version` somada de 1 para que uma tela aberta com a
  versão anterior receba "alguém mudou isto" em vez de gravar por cima.
- **Saldo do estoque** (`stock_balances`) é projeção do livro: depois de devolver movimentações,
  recalcule (passo 5).
- **Sem `restaurant_id`** (globais): `users`, `sessions`, `accounts`, `verifications`, `rate_limits`,
  `email_sends`, `units`, `movement_reasons`. Usuário e login não se restauram por restaurante; se
  precisar, filtre pelo `user_id` dos membros do restaurante.
- Gatilhos de inserção que exigem **caixa aberto** (`tab_payments`, `tab_payment_removals`,
  `cash_entries`, `cash_counts`): para devolver um pagamento de um turno já fechado, desligue só esse
  gatilho dentro da transação e religue antes do `commit` (exemplo abaixo). `ALTER TABLE` é
  transacional: se algo falhar, o `rollback` religa.
- Ordem: pais antes dos filhos (`items` antes de `stock_movements`, `orders` antes de
  `order_lines`, `table_tabs` antes de `tab_payments`).

### 3.2 Passo a passo

Exemplo: os pagamentos do restaurante `R` sumiram às 14:32 de Brasília.

1. **Branch no ponto** (um minuto antes): `neon branches create --name recuperar-20261210
   --parent 2026-12-10T17:31:00Z` e `neon connection-string recuperar-20261210` →
   `RECUPERACAO_URL`. No Console: **Branches > New branch** > "Past data" com data e hora (tem de
   estar dentro da janela de histórico).
2. **Exporte** as linhas do restaurante:

   ```sh
   psql "$RECUPERACAO_URL" -v ON_ERROR_STOP=1 \
     -c "\copy (select * from tab_payments where restaurant_id = 'R') to 'tab_payments.csv' with csv header"
   ```

3. **Grave na produção** numa transação, com o papel dono (`PRODUCAO_DONO_URL`):

   ```sql
   -- psql "$PRODUCAO_DONO_URL" -v ON_ERROR_STOP=1
   begin;
   create temp table recuperado (like tab_payments);
   \copy recuperado from 'tab_payments.csv' with csv header
   alter table tab_payments disable trigger tab_payments_open_cash_session;
   insert into tab_payments select * from recuperado on conflict (id) do nothing;
   alter table tab_payments enable trigger tab_payments_open_cash_session;
   select count(*) as de_volta from tab_payments where id in (select id from recuperado);
   commit; -- ou rollback, se o número não for o esperado
   ```

   Para tabela editável (exemplo `items`), troque o `insert` por:

   ```sql
   update items t
      set (description, description_normalized, subgroup_id, active, reorder_point, par_level,
           updated_at, updated_by) =
          (r.description, r.description_normalized, r.subgroup_id, r.active, r.reorder_point,
           r.par_level, now(), null),
          version = t.version + 1
     from recuperado r
    where t.id = r.id;
   insert into items select * from recuperado on conflict (id) do nothing;
   ```

   (A lista de colunas sai de `\d items`; não inclua `id`, `restaurant_id`, `created_*` nem
   `version`. Em `items`, custo médio e último custo vêm do livro e a unidade de estoque trava depois
   da primeira movimentação: deixe essas colunas fora.)
4. **Mais de uma tabela**: repita 2 e 3 na ordem pais → filhos, de preferência na mesma transação.
5. **Recalcule o saldo**, se mexeu em `stock_movements`:

   ```sql
   update stock_balances b set quantity = l.total, updated_at = now()
     from (select item_id, sum(quantity) as total from stock_movements
            where restaurant_id = 'R' group by 1) l
    where l.item_id = b.item_id and b.quantity <> l.total;
   ```

6. **Confira** com `pnpm ops:conferir-backup --restaurado "$RECUPERACAO_URL" --corte <ponto − 5 min>`:
   para o restaurante `R` as diferenças têm de sumir e o saldo tem de bater com o livro.
7. **Apague a branch** (`neon branches delete recuperar-20261210`) e **registre** na seção 7.

Restaurar **um restaurante inteiro** a um ponto (desfazer tudo que ele fez depois) não é feito:
apagaria lançamentos do livro. O caminho é devolver o que sumiu (acima) e corrigir o que entrou
errado com estornos pelo sistema.

Testado em 2026-12-10 no Postgres 17 local: export com `\copy`, importação com o gatilho do caixa
desligado na transação e conferência sem diferença.

## 4. Quem pode fazer

No Neon ([User permissions](https://neon.com/docs/manage/user-permissions)): Editor e Admin do
projeto criam e apagam branches e pegam a URL de conexão; só Admin cria chave de API da organização
ou do projeto e gerencia o acesso. A página não lista a restauração; tratamos como ação de Admin.

Regra do projeto:

| Ação | Quem faz | Quem confere |
|---|---|---|
| Restaurar a produção inteira (seção 2) | Ademir (Admin do projeto no Neon) | outra pessoa da equipe técnica, quando houver; até lá, o simulado e as checagens do passo 6 |
| Restaurar tabela ou restaurante (seção 3) | Ademir | o gerente do restaurante confere na tela (pedidos, contas, estoque) |
| Rodar o simulado e baixar backup | Ademir; a CI pelo ambiente `producao-backup` | — |
| Guardar a chave privada do backup (age) | Ademir | — |

Gerente, caixa e demais papéis do sistema **não** restauram: não há tela para isso. Quem tem a URL
com o papel dono tem acesso a todos os restaurantes; ela fica só no ambiente `producao-backup` do
GitHub e no gerenciador de senhas do Ademir, nunca no código nem em `.env` versionado.

## 5. Backup extra fora do Neon (`pg_dump`)

O histórico do Neon não ajuda se o projeto do Neon for apagado, se a conta tiver problema ou se o
erro for percebido depois de 7 dias. Por isso há uma cópia diária fora dele.

- **Quando**: todo dia às 03:00 de Brasília (`06:00Z`), pelo workflow
  [`.github/workflows/backup.yml`](../../.github/workflows/backup.yml) (também roda pelo botão "Run
  workflow").
- **O quê**: `pg_dump` no formato custom do banco todo, pela imagem `postgres:17` (mesma versão do
  Neon), feito por [`scripts/operacao/backup.sh`](../../scripts/operacao/backup.sh). Use a URL do
  **compute só de leitura** da branch de produção (read replica, disponível também no plano Free) com
  o papel dono: o dump não pesa no compute do app e a URL não consegue escrever.
- **Conferência de todo backup**: o job restaura o arquivo numa base vazia (`pg_restore
  --exit-on-error`) e roda as mesmas checagens do simulado contra a produção, com corte 5 minutos
  antes do início do dump. Backup que não restaura ou não bate deixa o job vermelho e não é enviado.
- **Criptografia**: [age](https://age-encryption.org), com a chave pública no GitHub. A chave
  privada nunca vai para o GitHub nem para a nuvem: fica no gerenciador de senhas do Ademir e numa
  cópia impressa guardada fora do restaurante. Sem ela, o backup não abre.
- **Onde**: Cloudflare R2 ([preço](https://developers.cloudflare.com/r2/pricing/)): 10 GB-mês
  grátis, sem custo de saída (baixar o backup para restaurar não paga nada), API S3 e outra empresa
  que não o Neon. Prefixos `diario/` e `mensal/` (cópia do dia 1).
- **Por quanto tempo**: regras de ciclo de vida do bucket (R2 > bucket > **Settings > Object
  lifecycle rules**): `diario/` apaga com 35 dias, `mensal/` com 400 dias (12 meses e folga). E uma
  trava ([bucket lock](https://developers.cloudflare.com/changelog/2025-03-06-r2-bucket-locks/)) de
  30 dias em tudo, para que uma chave vazada não consiga apagar os backups recentes:
  `npx wrangler r2 bucket lock add <bucket> --name 30-dias --retention-days 30`. O backup tem dado
  pessoal (nome e e-mail da equipe e dos donos): o prazo fixo e a criptografia são parte do cuidado
  com a LGPD.
- **Log público**: enquanto o repositório for público, o log das Actions também é. O workflow só
  imprime o resumo (OK ou número de diferenças), nunca id de restaurante nem valores.
- **Atenção**: o GitHub desliga workflow agendado de repositório público depois de 60 dias sem
  commit. Se a `main` ficar parada, confira a aba Actions.

### 5.1 Configurar (uma vez)

1. R2: criar o bucket `ordermenu-backup`, as duas regras de ciclo de vida, a trava de 30 dias e um
   token de API com **Object Read & Write** só nesse bucket.
2. No notebook: `age-keygen -o ordermenu-backup.key`. A linha `# public key: age1...` vai para o
   GitHub; o arquivo vai para o gerenciador de senhas e é apagado do disco.
3. GitHub > Settings > **Environments** > novo `producao-backup` (com "Deployment branches" só
   `main`):
   - secrets: `BACKUP_DATABASE_URL` (compute só de leitura, papel dono), `BACKUP_S3_ACCESS_KEY_ID`,
     `BACKUP_S3_SECRET_ACCESS_KEY`, `NEON_API_KEY` (chave do projeto, para o simulado);
   - variables: `BACKUP_AGE_RECIPIENT` (`age1...`), `BACKUP_S3_BUCKET`, `BACKUP_S3_ENDPOINT`
     (`https://<conta>.r2.cloudflarestorage.com`), `NEON_PROJECT_ID`, `NEON_BRANCH_ID`.
4. Actions > **Backup do banco** > **Run workflow**. Sem a configuração o job só avisa e fica verde.

### 5.2 Restaurar de um `pg_dump`

Quando o Neon não ajuda (projeto perdido, erro com mais de 7 dias):

```sh
aws s3 cp s3://ordermenu-backup/diario/restaurante-2026-12-10T0600Z.dump.age . --endpoint-url "$R2"
age --decrypt -i ordermenu-backup.key -o backup.dump restaurante-2026-12-10T0600Z.dump.age
# banco novo (branch nova no Neon, ou projeto novo) e depois:
pg_restore --no-owner --no-acl --exit-on-error --dbname="$DESTINO_URL" backup.dump
```

Depois, rode `pnpm db:migrate` (aplica o que entrou depois do backup) e recrie os papéis e
permissões do app como no primeiro deploy (`--no-acl` não traz os `GRANT`). Para pegar só um
restaurante, restaure o dump numa base à parte e siga a seção 3 a partir dela.

## 6. Simulado de restauração

Prova que a restauração funciona antes de precisar dela.
[`scripts/operacao/simulado-restauracao.mts`](../../scripts/operacao/simulado-restauracao.mts):

1. cria pela API do Neon a branch `simulado-AAAAMMDD-HHMM` no ponto pedido (padrão: 1 hora atrás);
2. roda as checagens nela e na produção, as duas com o mesmo corte (5 minutos antes do ponto, para
   que uma transação que começou antes do ponto e terminou depois não vire diferença), por
   restaurante: quantidade de pedidos e soma do total, contas, pagamentos e soma, pagamentos
   removidos, lançamentos do caixa, movimentações do estoque e soma, registros da auditoria;
3. confere nos dois bancos se o saldo do estoque (`stock_balances`) é a soma do livro, item a item;
4. compara, imprime o relatório e apaga a branch (`--manter-branch` deixa para investigar).

Como esses registros só são inseridos, a produção filtrada pelo corte tem de bater exatamente com o
passado. Sai com código 1 se houver qualquer diferença.

```sh
# bash
NEON_API_KEY=... NEON_PROJECT_ID=... NEON_BRANCH_ID=... PRODUCTION_CHECK_URL=... \
  pnpm ops:simulado --em 2026-12-10T12:00:00Z --relatorio simulado.md
```

```bat
:: cmd do Windows
set NEON_API_KEY=...
set NEON_PROJECT_ID=...
set NEON_BRANCH_ID=...
set PRODUCTION_CHECK_URL=...
pnpm ops:simulado --relatorio simulado.md
```

`NEON_DATABASE` (padrão `neondb`) e `NEON_ROLE` (padrão `neondb_owner`) escolhem o banco e o papel
da branch. O workflow de backup roda o simulado sozinho todo dia 1, só com o resumo no log.

Os testes ficam em `tests/integration/operations/` (checagens contra Postgres real, cliente da API
com `fetch` falso, simulado com uma "branch" igual e outra vazia) e rodam nas partes `todos-N` da CI.

## 7. O que falta fazer em produção

Nada disto roda antes do primeiro deploy (ainda sem data). Responsável por tudo: **Ademir**.

| # | Tarefa | Quando |
|---|---|---|
| 1 | Criar o projeto no Neon no plano **Launch**, janela de histórico em **7 dias**, branch de produção **protegida** (seção 1) | no primeiro deploy |
| 2 | Criar o compute só de leitura da produção e anotar a URL com o papel dono | no primeiro deploy |
| 3 | Bucket R2 com ciclo de vida e trava, chave age, ambiente `producao-backup` no GitHub (seção 5.1) | no primeiro deploy |
| 4 | Rodar "Backup do banco" pelo botão e conferir o arquivo no R2 | dia do primeiro deploy |
| 5 | **Primeiro simulado real**: `pnpm ops:simulado --relatorio` no notebook, ponto de 1 hora antes, e registrar abaixo | **2027-01-15**, ou 7 dias depois do primeiro deploy, o que vier depois |
| 6 | Restaurar um `pg_dump` baixado do R2 num Postgres local (seção 5.2) e rodar a conferência | junto com o 5 |
| 7 | Ensaiar a seção 3 numa branch (não na produção): apagar um pagamento na branch e devolver | junto com o 5 |
| 8 | Revisar o plano (Launch × Scale) e este documento | a cada 6 meses, ou ao ter SLA com cliente |

Registro de simulados e restaurações:

| Data | Tipo | Ponto (UTC) | Resultado | Quem fez | Quem conferiu |
|---|---|---|---|---|---|
| — | — | — | — | — | — |

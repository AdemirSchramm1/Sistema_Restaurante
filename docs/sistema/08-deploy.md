# Deploy na Vercel com Neon (roteiro)

Roteiro para montar a homologação e a produção do OrderMenu. Quem faz o deploy é o dono do projeto;
este arquivo diz o que fazer, em que ordem e o que conferir. Backup, restauração para um ponto no
tempo e o simulado de restauração estão em [07 — Operação](07-operacao.md); aqui só se aponta para
lá.

Escrito em 2026-12-10 e revisto em 2026-12-26 contra o código da `main` (`cb336a7`, com o pool do
PR #89, a trava e os cabeçalhos do #90, o Sentry do #91, o limite de requisições do #93 e a
migração 0025) e a documentação da Vercel, do Neon e do Resend daquele dia (links no fim). Painéis mudam de nome: se um menu não bater, procure pelo nome
da configuração.

Nos exemplos o domínio é `exemplo.com.br`: troque pelo seu.

| O quê                  | Homologação                      | Produção                    |
| ---------------------- | -------------------------------- | --------------------------- |
| Endereço               | `https://homolog.exemplo.com.br` | `https://app.exemplo.com.br` |
| Ambiente da Vercel     | Preview, só do ramo `homologacao` | Production (ramo `main`)    |
| Banco (Neon)           | ramo `homologacao`               | ramo `production`           |
| Região                 | `gru1` + `aws-sa-east-1`         | `gru1` + `aws-sa-east-1`    |
| E-mail                 | Resend, chave própria            | Resend, chave própria       |
| Fotos                  | loja Blob `ordermenu-homolog`    | loja Blob `ordermenu-prod`  |

## 0. Antes de começar

- **Plano da Vercel.** O plano Hobby é só para uso pessoal, sem fim comercial. Restaurante pagando
  pelo sistema pede o plano **Pro**. Uma região de função basta (o Hobby já permite uma).
- **Plano do Neon.** No Free o banco dorme depois de 5 min parado e isso não se desliga: a primeira
  tela depois de uma pausa espera o banco acordar. No **Launch** dá para desligar o "scale to zero" da
  produção, e a janela de restauração passa de 6 horas para 7 dias. Recomendação: Launch para a
  produção; a homologação pode dormir.
- Ferramentas no notebook: `git`, `node` 22, `pnpm` e o repositório atualizado (já instalados).

## 1. Dois ambientes: homologação e produção

**Recomendação: um projeto no Neon com dois ramos fixos (`production` e `homologacao`) e uma
homologação só, num ramo do Git chamado `homologacao`.** Sem banco por PR por enquanto.

Por que não um ramo do Neon por preview (a integração da Vercel faz isso sozinha):

- A integração injeta `DATABASE_URL` com o papel dono do banco. O app tem de conectar com um papel
  **sem** `BYPASSRLS` e que não seja dono das tabelas (ADR 0004): com o dono, o RLS não vale e os
  testes de homologação não provam o isolamento entre restaurantes.
- O ramo do preview é cópia do ramo principal, ou seja, levaria dados reais de clientes (e-mails,
  hashes de senha) para cada PR.
- Cada preview teria de migrar no build com a URL do dono, que ficaria exposta em todo build de PR.
- O `BETTER_AUTH_URL` é um endereço fixo (links dos e-mails, QR codes, origem aceita pelo Better
  Auth); cada preview tem um endereço aleatório diferente.

Quando o time crescer, dá para rever isso (ver "Depois" no fim).

### 1.1 Neon: projeto e ramos

1. No [Console do Neon](https://console.neon.tech), **New Project**: nome `ordermenu`, Postgres 17,
   região **AWS South America (São Paulo) `aws-sa-east-1`** (não muda depois de criado).
2. O ramo padrão (`production`) já vem com o banco `neondb` e o papel `neondb_owner`, que é o **dono
   do banco**. Em **Branches → production**, marque o ramo como **protegido** (Protected): existe
   no Launch e no Scale, não no Free.
3. Migre a produção e crie o login do app (passos 4 e 1.2). Só **depois**, e **antes de existir
   qualquer dado real**, crie o ramo `homologacao` a partir de `production` (**Branches → New
   branch**). Ele nasce com as tabelas, os papéis e nenhum cliente.
4. Nunca use "Reset from parent" no ramo `homologacao` depois que a produção tiver clientes: isso
   copia os dados reais. Para recomeçar a homologação, apague o ramo e crie outro do tipo "schema
   only" (só estrutura), ou rode as migrações num ramo vazio.

### 1.2 O login do app (papel sem `BYPASSRLS`)

Crie o login **por SQL**, nunca pelo painel: o papel criado pelo Console ou pela API do Neon entra em
`neon_superuser`, que lê e escreve em todas as tabelas (furaria o "só inserção" da trilha de
auditoria e das movimentações de estoque). O papel criado por SQL só tem o que se der a ele.

Depois da primeira migração (o papel `app_user` nasce na 0001), no **SQL Editor** do Neon, no ramo
`production`, com o papel `neondb_owner`:

```sql
CREATE ROLE app_login LOGIN PASSWORD '<senha longa e aleatória>' NOSUPERUSER NOBYPASSRLS IN ROLE app_user;

-- Conferir: tem de voltar f, f, t
select rolsuper, rolbypassrls, pg_has_role('app_login', 'app_user', 'member')
from pg_roles where rolname = 'app_login';
-- E não pode ser membro de neon_superuser: tem de voltar f
select pg_has_role('app_login', 'neon_superuser', 'member');
```

Gere a senha com, por exemplo, `node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"`.
O ramo `homologacao` criado depois herda o papel com a mesma senha. Troque a senha dele lá
(`ALTER ROLE app_login PASSWORD '<outra senha>'`, no SQL Editor com o ramo `homologacao`
selecionado), para que a senha da homologação não abra a produção.

### 1.3 Vercel: projeto e ramo de homologação

1. Na Vercel, **Add New → Project**, importe `AdemirSchramm1/Sistema_Restaurante`. Framework
   **Next.js**; o resto vem do `package.json` (pnpm 10 pelo `packageManager`).
2. **Settings → Build and Deployment → Node.js Version: 22.x** (a mesma da CI).
3. **Não instale a integração do Neon** neste projeto (motivos acima): as variáveis do banco vão à
   mão (passo 5).
4. Crie o ramo `homologacao` no GitHub a partir da `main`.
5. **Só a `main` e a `homologacao` geram deploy.** Em **Settings → Git → Ignored Build Step**,
   escolha "Run my Bash script" com:

   ```bash
   if [ "$VERCEL_ENV" = "production" ] || [ "$VERCEL_GIT_COMMIT_REF" = "homologacao" ]; then exit 1; else exit 0; fi
   ```

   (`exit 1` = construir, `exit 0` = pular). Assim os PRs não geram previews quebrados sem banco; quem
   testa o PR é a CI do GitHub.

6. **Settings → Deployment Protection:** deixe **Standard Protection** com Vercel Authentication. A
   homologação fica atrás do login da Vercel (só quem é do time abre). Para testar a homologação
   num celular ou tablet sem conta na Vercel, use um link de compartilhamento do deploy ou desligue a
   proteção só enquanto testa. A produção fica aberta.

Para pôr um PR na homologação: migre o banco da homologação se o PR tiver migração (passo 4) e
depois, no notebook, `git push --force origin <ramo-do-pr>:homologacao`. O ramo `homologacao` é
descartável: sempre recebe o que está sendo testado.

## 2. Região

- **Neon:** `aws-sa-east-1` (São Paulo), a única da América do Sul. Escolhida na criação do projeto.
- **Vercel (funções):** `gru1` (São Paulo). As funções novas nascem em `iad1` (Washington): troque em
  **Settings → Functions → Function Regions**, marque só **São Paulo, Brazil (gru1)** e desmarque o
  resto. Vale a partir do próximo deploy.
- **Blob:** `gru1`, escolhida na criação da loja (passo 7).
- **Resend:** região de envio `sa-east-1`, escolhida ao adicionar o domínio (passo 6).

Conferir: abra qualquer tela da produção e veja o cabeçalho de resposta `x-vercel-id` (DevTools →
Rede): ele termina com `gru1::...`. O `04-desempenho.md` conta 1 a 5 ms por ida ao banco na mesma
região e mais de 100 ms em regiões diferentes: com `iad1` cada tela ficaria várias vezes mais lenta.

## 3. Conexão e pool

Cada ramo do Neon tem duas URLs em **Dashboard → Connect** (marque ou desmarque **Connection
pooling**):

| Uso                              | Variável                 | Host                         | Papel          |
| -------------------------------- | ------------------------ | ---------------------------- | -------------- |
| App (telas, ações, rotas)        | `DATABASE_URL`           | com **`-pooler`** no nome    | `app_login`    |
| Migração (só no notebook)        | `DATABASE_MIGRATION_URL` | **direto**, sem `-pooler`    | `neondb_owner` |

Formato: `postgresql://app_login:<senha>@ep-xxxx-pooler.sa-east-1.aws.neon.tech/neondb?sslmode=require`.
O Console mostra a URL do `neondb_owner`; para a do app troque usuário e senha por `app_login` e a
senha do passo 1.2, mantendo o host com `-pooler`.

Por que assim:

- O pooler do Neon é PgBouncer em modo **transação**. O app só usa o que esse modo aceita: o
  restaurante do RLS vai com `set_config(..., true)` dentro da transação (`withTenantTx`), e as
  travas são de transação (`pg_advisory_xact_lock`). Nada de `SET` de sessão, `LISTEN` ou `PREPARE`
  em SQL.
- A migração precisa da conexão direta: roda tudo numa transação longa, usa `lock_timeout` na
  abertura da conexão e o `ALTER DATABASE` da 0021.

**Pool:** `createDb` abre no máximo **10 conexões por instância** (`src/infra/db/db.ts`). Fica assim:

- No Fluid Compute uma instância atende vários pedidos ao mesmo tempo, e as conexões são com o
  PgBouncer, que aceita até 10.000 clientes. Quem limita o banco é o pool do PgBouncer: 90% do
  `max_connections` do compute, por papel e banco (com 1 CU são 405). Com 10 instâncias × 10 = 100
  conexões de cliente, sobra folga.
- A conexão parada fecha em 5 s (`idleTimeoutMillis`) e o pool é entregue ao `attachDatabasePool` de
  `@vercel/functions` (`src/infra/server.ts`), como a Vercel e o Neon recomendam no Fluid Compute:
  as conexões paradas fecham antes de a instância ser suspensa, em vez de ficarem "fantasmas" no
  pooler. Fora da Vercel (testes, notebook) o `attachDatabasePool` não espera nada.
- **Não** baixe para 1: a Vercel avisa que isso não reduz o total e trava a concorrência na instância.
- Depois do primeiro mês, veja em **Neon → Monitoring** o gráfico de conexões. Só mexa no número com
  medição.

## 4. Migrações

**Decisão: manuais, do notebook, num passo separado do deploy. Nunca no build.**

- No build, a URL do dono do banco ficaria em todo deploy, e uma migração que trava (o migrador
  desiste após 3 s esperando tabela em uso) derrubaria o deploy no meio do expediente.
- O migrador (`pnpm db:migrate`) roda todas as pendentes **numa transação só**: ou entram todas, ou
  nenhuma.
- **Papel:** `neondb_owner`, o dono do banco. A 0021 faz `ALTER DATABASE … SET jit = off`, que só o
  dono pode; com outro papel ela falha com `must be owner of database` e nada entra. Conferir antes:
  `select pg_get_userbyid(datdba) from pg_database where datname = current_database()` (no SQL
  Editor com `neondb_owner`) devolve `neondb_owner`.

### 4.1 Ordem: banco primeiro, código depois

As migrações deste projeto são feitas para rodar **antes** do código que precisa delas (a 0022, por
exemplo, só cria tabela e não quebra a versão anterior). A ordem de toda entrega com migração é:

1. **Homologação:** migre o ramo `homologacao`, ponha o PR no ramo `homologacao` do Git e teste.
2. **Produção, fora do horário do restaurante** (de madrugada ou no dia de folga):
   1. Migre o ramo `production`.
   2. Se a entrega tiver `ALTER DATABASE … SET` (como a 0021), reinicie o compute: **Branches →
      production → Computes → Restart compute**. Isso derruba as conexões abertas; as novas já saem
      com a configuração nova.
   3. Faça o merge do PR na `main`: a Vercel publica o código novo.
   4. Abra o app e faça um pedido de ponta a ponta.

**Primeira vez (banco vazio):** as migrações 0000 a 0025 (e as que entrarem depois) rodam todas de
uma vez, inclusive a 0022 (limite de tentativas), a 0023 (desconto), a 0024 (envios do e-mail de
confirmação) e a 0025 (`search_path` das funções `SECURITY DEFINER` termina em `pg_temp`, ADR 0004).
O código da `main` depende delas: têm de estar no banco antes do primeiro deploy. A 0025 faz
`ALTER FUNCTION`, que também pede o papel dono (`neondb_owner`).

### 4.2 Como rodar (Prompt de Comando do Windows)

Na pasta `C:\Sistema_Restaurante`, com a `main` atualizada (`git pull`):

```bat
set "DATABASE_MIGRATION_URL=postgresql://neondb_owner:<senha>@ep-xxxx.sa-east-1.aws.neon.tech/neondb?sslmode=require"
pnpm db:migrate
```

- As **aspas em volta de tudo** são obrigatórias: sem elas o `&` da URL corta o comando no `cmd`.
- A URL é a **direta** (sem `-pooler`). O valor do `set` vale mais que o do `.env.local`.
- Feche o Prompt depois: a senha do dono não deve ficar na janela.
- Saída esperada: `Migrações aplicadas.` Se aparecer "A migração esperou 3 s por uma tabela em
  uso...", nada mudou: rode de novo em alguns minutos.
- Conferir o que entrou: `select count(*) from drizzle.__drizzle_migrations` tem de dar o número de
  arquivos `.sql` em `src/infra/db/migrations`.

Regras que já valem (`02-convencoes.md`): nunca alterar migração já aplicada em produção; checagem
e chave estrangeira nova em tabela com dados vão com `NOT VALID`; índice `CONCURRENTLY` vai em script
à parte, também fora do horário.

## 5. Variáveis de ambiente

Em **Settings → Environment Variables**. Marque o ambiente certo em cada uma: **Production** para a
produção; **Preview** com o ramo **`homologacao`** escolhido em "Git branch" para a homologação. Não
marque **Development**. As secretas vão como **Sensitive**. Variável nova ou alterada só vale no
**próximo deploy** (Deployments → ⋯ → Redeploy).

| Variável                 | Para que serve                                                                  | Homologação                                                    | Produção                                                     |
| ------------------------ | ------------------------------------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------ |
| `DATABASE_URL`           | Conexão do app; papel sem `BYPASSRLS`                                            | URL **com pooler**, `app_login`, ramo `homologacao`            | URL **com pooler**, `app_login`, ramo `production`           |
| `DATABASE_MIGRATION_URL` | Só para `pnpm db:migrate` e `db:dev-login`                                        | **Não criar na Vercel** (só no `set` do notebook)              | **Não criar na Vercel**                                      |
| `BETTER_AUTH_SECRET`     | Assina sessões e tokens                                                          | Segredo próprio, 32+ caracteres                                | Outro segredo, 32+ caracteres; nunca o mesmo da homologação  |
| `BETTER_AUTH_URL`        | Endereço público: base dos links dos e-mails e origem aceita no login            | `https://homolog.exemplo.com.br`                               | `https://app.exemplo.com.br`                                 |
| `MAILER`                 | Quem envia e-mail: `memory`, `file` ou `resend`                                  | `resend`                                                       | `resend`                                                     |
| `RESEND_API_KEY`         | Chave do Resend                                                                  | Chave só de envio, nome `homologacao`                          | Outra chave só de envio, nome `producao`                     |
| `MAIL_FROM`              | Remetente                                                                        | `"OrderMenu Homologação <nao-responda@mail.exemplo.com.br>"`   | `"OrderMenu <nao-responda@mail.exemplo.com.br>"`             |
| `MAIL_DIR`               | Pasta do `MAILER=file` (testes ponta a ponta)                                    | Não criar                                                      | Não criar                                                    |
| `MENU_PHOTOS`            | Onde ficam as fotos: `memory`, `file` ou `vercel-blob`                           | `vercel-blob`                                                  | `vercel-blob`                                                |
| `MENU_PHOTO_DIR`         | Pasta do `MENU_PHOTOS=file`                                                      | Não criar                                                      | Não criar                                                    |
| `BLOB_READ_WRITE_TOKEN`  | Acesso à loja Blob, se não for por OIDC                                          | Só se a loja pedir (passo 7)                                   | Só se a loja pedir (passo 7)                                 |
| `TEST_DATABASE_URL`      | Só testes de integração                                                          | Não criar                                                      | Não criar                                                    |
| `SENTRY_DSN` | Liga o aviso de erros no Sentry (spec 027); sem ela, os erros só vão para o log | DSN do projeto do Sentry (o mesmo serve; o ambiente vem de `VERCEL_ENV`) | DSN do projeto do Sentry |
| `ERROR_REPORTER`, `ERROR_DIR` | Erros num arquivo (testes ponta a ponta) | Não criar | Não criar |

**Trava na Vercel** (`src/infra/production-env.ts`): na produção e na homologação (`VERCEL_ENV` é
`production` ou `preview`), o app se recusa a subir e o log da Vercel mostra "Configuração da Vercel
recusada" com a lista do que está errado (só o nome da variável, nunca o valor) quando:

- `MAILER` não é `resend`. Sem valor, o código cai em `memory`: o e-mail não sai e o texto, com o
  link de redefinição de senha, iria para o log;
- `MENU_PHOTOS` não é `vercel-blob`. Sem valor, a foto ficaria na memória e sumiria;
- `BETTER_AUTH_SECRET` tem menos de 32 caracteres ou é o do `.env.example`;
- `BETTER_AUTH_URL` não começa com `https://` ou termina com `/`;
- `DATABASE_URL` usa o dono do banco (papel terminado em `_owner`, que passa por cima do RLS) ou a
  senha de desenvolvimento `app_login`;
- `DATABASE_MIGRATION_URL` existe na Vercel.

No notebook, nos testes e na CI a trava não confere nada.

Outros cuidados:
- Faltando `DATABASE_URL`, `BETTER_AUTH_URL` ou `BETTER_AUTH_SECRET`, a tela mostra erro com
  "Defina ... (veja .env.example)": confira o nome e o ambiente marcado.
- **`BETTER_AUTH_URL` sem barra no fim** e com `https://`. Com ele em `https`, os cookies de sessão
  saem com `Secure`.
- Gere o segredo com
  `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`. Trocar o
  segredo depois desconecta todo mundo.
- A Vercel também cria variáveis próprias (`VERCEL_*`, `BLOB_STORE_ID`, `VERCEL_OIDC_TOKEN`). Não
  mexa nelas.

## 6. E-mail (Resend) com domínio próprio

A confirmação de e-mail do dono (ADR 0008, spec 025) bloqueia a entrada até o dono clicar no link:
sem e-mail funcionando, **ninguém consegue criar restaurante**. O convite e a redefinição de senha
também saem por aqui.

1. Crie a conta no [Resend](https://resend.com). **Domains → Add domain**: use um **subdomínio só
   para envio**, por exemplo `mail.exemplo.com.br` (o domínio principal fica livre para o seu e-mail
   normal). Região de envio: **São Paulo (`sa-east-1`)**.
2. O Resend mostra os registros. No DNS do domínio (na Vercel, se o domínio estiver lá, ou no
   Registro.br/no seu provedor), crie exatamente o que ele pedir. Para o subdomínio `mail`, são:

   | Tipo | Nome                     | Valor                                          | Para quê                          |
   | ---- | ------------------------ | ---------------------------------------------- | --------------------------------- |
   | MX   | `send.mail`              | `feedback-smtp.sa-east-1.amazonaws.com` (prioridade 10) | retorno de devoluções (Return-Path) |
   | TXT  | `send.mail`              | `"v=spf1 include:amazonses.com ~all"`           | **SPF**                           |
   | TXT  | `resend._domainkey.mail` | a chave `p=...` que o Resend mostra            | **DKIM**                          |

   Copie os valores do painel do Resend, não desta tabela: a região muda o host do MX.

3. Espere ficar **Verified** no Resend (minutos a algumas horas).
4. **DMARC** (recomendado): um TXT em `_dmarc.exemplo.com.br` com
   `v=DMARC1; p=none; rua=mailto:<seu e-mail>`. Comece com `p=none` (só relatório); depois de umas
   semanas sem falha nos relatórios, passe para `p=quarantine`.
5. **API Keys → Create API Key**, permissão **Sending access**, restrita ao domínio. Uma para
   `producao` e outra para `homologacao` (passo 5).
6. Limites do plano grátis: 3.000 e-mails por mês e 100 por dia, somando os dois ambientes. O app
   manda no máximo 5 e-mails de confirmação por endereço em 30 dias (spec 025). Se passar disso, o
   plano Pro custa US$ 20/mês.

Conferir: crie uma conta na homologação com um e-mail seu do Gmail. O e-mail chega na caixa de
entrada (não no spam) e, em "Mostrar original", aparece `SPF: PASS`, `DKIM: PASS` e `DMARC: PASS`.

## 7. Fotos (Vercel Blob)

As fotos do cardápio vão para uma loja Blob **pública** (ADR 0006; o código grava com
`access: "public"` e cache de um ano). O modo da loja (pública ou privada) e a região **não mudam
depois**.

1. **Storage → Create → Blob**. Nome `ordermenu-prod`, acesso **Public**, região **São Paulo
   (`gru1`)**.
2. Na loja, **Projects → Connect to Project**: o projeto, só o ambiente **Production**.
3. Repita com `ordermenu-homolog`, ligada só ao **Preview**. Assim uma foto de teste nunca apaga ou
   cobre uma foto real.
4. A Vercel liga a loja por OIDC (`BLOB_STORE_ID` e `VERCEL_OIDC_TOKEN`), e o `@vercel/blob` 2.9 do
   projeto usa isso sozinho. `BLOB_READ_WRITE_TOKEN` só é necessário se você marcar "Add a
   read-write token" ao ligar; não precisa.
5. `MENU_PHOTOS=vercel-blob` nos dois ambientes (passo 5) e **Redeploy**.

Conferir: como gerente, ponha uma foto num produto. A imagem carrega de
`https://<id>.public.blob.vercel-storage.com/menu/<photoId>/600.webp` e aparece no cardápio do
cliente. A foto enviada pelo navegador já vai reduzida (lado maior até 1600 px), abaixo do limite de
4,5 MB do corpo da função.

## 8. Domínio e HTTPS

A leitura do QR code pela câmera (tablet da mesa, comanda) só funciona em página segura (`https`):
o navegador não libera a câmera em `http`. A Vercel serve tudo em HTTPS com certificado automático e
manda `http` para `https`.

1. **Settings → Domains → Add**: `app.exemplo.com.br` (Production). Se quiser o domínio puro
   (`exemplo.com.br`) ou `www`, adicione e marque **Redirect to** `app.exemplo.com.br`: um endereço
   só, igual ao `BETTER_AUTH_URL`. Os links dos e-mails, os QR codes e a checagem de origem do
   Better Auth usam esse endereço; a sessão aberta em outro endereço não vale nele.
2. Adicione `homolog.exemplo.com.br`, **Edit → Connect to an environment: Preview**, **Git branch:
   `homologacao`**.
3. No DNS do domínio, crie o que a Vercel pedir (normalmente um `CNAME` para o host que ela mostra,
   ou passe os nameservers do domínio para a Vercel). O certificado sai sozinho em minutos.
4. **Não ponha proxy na frente da Vercel** (por exemplo, a "nuvem laranja" da Cloudflare). A Vercel
   troca o `X-Forwarded-For` pelo IP de quem conectou nela; com um proxy no meio, esse IP seria o do
   proxy e todos os clientes dividiriam o mesmo limite de tentativas do login. Se o DNS estiver na
   Cloudflare, deixe os registros da Vercel em "DNS only".
5. O QR code das mesas e das comandas leva o `BETTER_AUTH_URL`. **Imprima os QR codes só depois de
   fixar o domínio final**: trocar o domínio invalida o que estiver colado nas mesas.

### 8.1 Limite de tentativas atrás da Vercel (specs 023 e 028)

Os limites contam por IP, lido do primeiro valor do `X-Forwarded-For` (telas e leituras de QR code:
`clientIp` em `src/actions/_client-ip.ts`; rota `/api/auth`: `advanced.ipAddress` em `src/infra/auth/auth.ts`). Na Vercel esse
cabeçalho é sobrescrito com o IP real do cliente (o cliente não consegue forjar), então está certo.
Conferir na produção, depois do deploy:

1. Erre a senha de propósito 2 vezes, do celular no 4G.
2. No SQL Editor (ramo `production`, papel `neondb_owner`):
   `select key, count from rate_limits where key like 'signInByIp:%' order by window_started_at desc limit 5;`
3. A chave tem de ser `signInByIp:<o IP público do seu celular>` (confira o IP num site como
   "qual é meu ip" no mesmo celular). Se aparecer `signInByIp:desconhecido` ou um IP da Vercel ou de
   um proxy, pare e avise: todos estariam no mesmo balde.

Lembrete: a equipe de um restaurante costuma sair pelo mesmo IP (o Wi-Fi da casa). O limite é de 10
senhas **erradas** em 5 minutos por IP; senha certa não conta. As leituras de QR code (spec 028)
contam `scanByIp:<IP>`, 240 por minuto: confira a chave do mesmo jeito depois de ler um QR code de
mesa no celular.

Fora da Vercel (servidor próprio, outro provedor), o que vale está em
[ADR 0010](adr/0010-limite-de-requisicoes.md): o proxy da frente tem de **sobrescrever** o
`X-Forwarded-For` com o IP de quem conectou (no nginx, `proxy_set_header X-Forwarded-For
$remote_addr;`). Sem isso, o cliente escolhe o próprio IP e os limites por IP não valem; os limites
por e-mail e por código de mesa, comanda ou tablet continuam valendo.

### 8.2 Cabeçalhos de segurança

Toda resposta sai com estes cabeçalhos (`src/infra/security-headers.ts`, ligados em
`next.config.ts`), e o servidor não anuncia o framework (`poweredByHeader: false`). O teste
`tests/e2e/security-headers.spec.ts` confere no servidor de verdade.

| Cabeçalho                   | Valor                                                          | Protege contra                                                     |
| --------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------ |
| `X-Frame-Options`           | `SAMEORIGIN`                                                   | outro site pôr o caixa numa moldura e enganar o clique             |
| `Content-Security-Policy`   | `frame-ancestors 'self'`                                       | o mesmo, na regra nova (a pré-visualização do cardápio usa moldura do próprio site) |
| `Permissions-Policy`        | `camera=(self), microphone=(), geolocation=(), payment=(), usb=()` | página de fora pedir câmera; nada usa microfone ou localização |
| `X-Content-Type-Options`    | `nosniff`                                                      | o navegador tratar um arquivo como outro tipo                      |
| `Referrer-Policy`           | `strict-origin-when-cross-origin`                              | o endereço inteiro (com código de mesa) ir para outro site         |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains`                          | alguém forçar `http` depois da primeira visita                     |

Conferir na produção: DevTools → Rede → a primeira resposta da página → Cabeçalhos de resposta.

### 8.3 Contas e acessos

O repositório é **público**: tudo o que entra num commit fica visível para sempre, mesmo apagado
depois. Em 2026-12-10 e de novo em 2026-12-26 o histórico inteiro foi varrido e não tem segredo real (só as senhas de
desenvolvimento `postgres` e `app_login`, que não valem fora do notebook e da CI). O que mais protege
a produção são as contas:

1. **Verificação em duas etapas** em GitHub, Vercel, Neon, Resend, no registro do domínio
   (Registro.br) e no provedor de DNS. Quem entra numa delas lê o banco ou troca o domínio.
2. **GitHub → Settings → Code security:** ligue **Secret scanning** e **Push protection** (de graça
   em repositório público): o GitHub recusa o push que tiver chave do Resend, da Vercel ou do Neon.
   Ligue também **Dependabot security updates**.
3. **GitHub → Settings → Branches:** proteja a `main` (merge só por PR, com a CI verde). A produção
   publica tudo o que entra na `main`.
4. **Vercel:** variáveis secretas como **Sensitive** (ninguém lê o valor depois de salvo); no time,
   só você como dono.
5. **Neon:** o banco aceita conexão de qualquer lugar da internet, com senha. As senhas são longas e
   aleatórias (passo 1.2); a do `neondb_owner` fica no notebook, na hora de migrar, e no ambiente
   `producao-backup` do GitHub (`BACKUP_DATABASE_URL`, num compute só de leitura, e a `NEON_API_KEY`
   do simulado; ver `07-operacao.md`), nunca na Vercel. Restringir por IP (IP Allow) só existe no
   plano Scale.
6. **Vazou uma senha ou chave?** Troque na hora: senha do papel no Neon (`ALTER ROLE ... PASSWORD`),
   chave no Resend, token no Blob, `NEON_API_KEY` e chaves do R2 do backup; atualize a variável na
   Vercel (ou o secret do ambiente `producao-backup` no GitHub) e faça **Redeploy**. Trocar o
   `BETTER_AUTH_SECRET` derruba todas as sessões.

O que é público de propósito: o cardápio do cliente (pelo QR), as fotos do cardápio (endereço
aleatório no Blob, sem nome do restaurante) e as telas de entrar, criar conta e recuperar senha
(com limite de tentativas, spec 023). Todas as telas da equipe e as rotas `/api` pedem sessão, e o
banco separa os restaurantes pelo RLS (ADR 0004).

## 9. Monitoramento, backup e o primeiro dono

### 9.1 Monitoramento

- **Erros do app (spec 027):** o Sentry gratuito, região EU, recebe os erros do servidor e das telas
  pela rota do próprio app e manda e-mail no erro novo e na rajada. `SENTRY_DSN` no passo 5; contas,
  regras de alerta e o botão de teste em [09-monitoramento-de-erros.md](09-monitoramento-de-erros.md).
- **Vercel → Logs:** erros das funções (filtre por nível `error`). A retenção é curta; para guardar
  mais, Observability Plus ou um Log Drain.
- **Vercel → Observability:** tempo e erros por rota.
- **Neon → Monitoring:** CPU, memória, conexões e o pool. Olhe na primeira semana nos horários de
  movimento.
- **Resend → Emails / Logs:** devoluções e e-mails marcados como spam.
- **Disponibilidade:** um monitor externo gratuito (UptimeRobot, Better Stack) abrindo
  `https://app.exemplo.com.br/entrar` a cada 5 minutos e avisando por e-mail ou celular. Essa tela
  passa pelo app; ainda não existe uma rota de saúde que consulte o banco (melhoria futura).
- **Desempenho real (spec 020):** a latência de produção ainda não foi medida, e a decisão do
  `cookieCache` do Better Auth ficou para depois dessa medição. Na primeira semana, meça as telas
  principais com `scripts/perf/ttfb.sh` apontando `BASE_URL` para a produção (como em
  `04-desempenho.md`) e decida o `cookieCache` com os números.

### 9.2 Backup e restauração

Ver [07 — Operação](07-operacao.md): backup, restauração para um ponto no tempo no Neon e o simulado
de restauração. Faça o simulado **antes** do primeiro cliente.

### 9.3 Primeiro usuário dono

Não existe usuário criado por script: o primeiro dono se cadastra pela tela, como qualquer
restaurante.

1. Com o e-mail funcionando (passo 6), abra `https://app.exemplo.com.br/criar-conta`.
2. Preencha restaurante, seu nome, um e-mail real e uma senha forte.
3. Abra o e-mail "confirme seu e-mail" e clique no link. Só então dá para entrar.
4. Entre, confira o fuso do restaurante (padrão `America/Sao_Paulo`), cadastre a equipe pelo convite
   (o convidado nasce confirmado) e o cardápio.

Não use `pnpm db:dev-login` em produção: ele cria `app_login` com a senha `app_login`.

## 10. Pronto para abrir: lista antes do primeiro cliente

**Infraestrutura**

- [ ] Vercel no plano Pro; funções só em `gru1`; `x-vercel-id` termina em `gru1`.
- [ ] Neon em `aws-sa-east-1`; ramo `production` protegido; scale to zero desligado na produção
      (plano Launch) ou aceito conscientemente.
- [ ] `app_login` criado por SQL: `rolbypassrls = f` e fora de `neon_superuser` (passo 1.2);
      senhas diferentes em produção e homologação.
- [ ] `DATABASE_URL` da produção com `-pooler` e `app_login`; `DATABASE_MIGRATION_URL` **não** está
      na Vercel.
- [ ] Todas as migrações aplicadas na produção (`drizzle.__drizzle_migrations` com o número de
      arquivos); compute reiniciado depois da 0021.
- [ ] Ramo `homologacao` do Neon sem nenhum dado real.

**Variáveis**

- [ ] `MAILER=resend` e `MENU_PHOTOS=vercel-blob` nos dois ambientes.
- [ ] `BETTER_AUTH_SECRET` diferente em cada ambiente, 32+ caracteres.
- [ ] `BETTER_AUTH_URL` = o domínio final, `https`, sem barra no fim.
- [ ] Redeploy feito depois da última mudança de variável.

**E-mail, fotos e domínio**

- [ ] Domínio de envio **Verified** no Resend; SPF, DKIM e DMARC com `PASS` num e-mail de teste no
      Gmail.
- [ ] Redefinição de senha chega e funciona; convite de funcionário chega e funciona.
- [ ] Foto de produto sobe, aparece no cardápio do cliente e vem de `*.public.blob.vercel-storage.com`.
- [ ] `http://` redireciona para `https://`; `www` e domínio puro redirecionam para o domínio
      do `BETTER_AUTH_URL`.
- [ ] Sem proxy na frente da Vercel; a chave `signInByIp:` em `rate_limits` mostra o IP real
      (passo 8.1).
- [ ] Cabeçalhos de segurança na resposta da produção (passo 8.2).
- [ ] Duas etapas em todas as contas; secret scanning, push protection e `main` protegida no
      GitHub (passo 8.3).
- [ ] O app subiu sem "Configuração da Vercel recusada" no log (passo 5).

**O restaurante funcionando (no celular, no tablet e no computador do caixa)**

- [ ] Câmera do tablet lê o QR da comanda (só em `https`).
- [ ] Ciclo completo: QR da mesa → pedido do cliente → cozinha → pronto → garçom → conta → caixa
      fechado.
- [ ] Ciclo da comanda individual, se o restaurante usar.
- [ ] QR codes impressos com o domínio final.

**Operação**

- [ ] Monitor de disponibilidade ligado e avisando você; Sentry recebendo o erro de teste
      (Equipe → Monitoramento → Gerar erro de teste) e o e-mail chegando.
- [ ] Simulado de restauração feito (ver `07-operacao.md`).
- [ ] Primeira medição de desempenho na produção anotada; decisão do `cookieCache` registrada.
- [ ] Horário de migração combinado (fora do expediente do restaurante).

## Depois (não precisa para abrir)

- **Banco por PR:** quando valer a pena, use a integração do Neon com o ramo por preview, mas com um
  prefixo de variável que não seja `DATABASE_URL`, um papel sem `BYPASSRLS` criado no ramo, migração
  no build só dos previews e `trustedOrigins` do Better Auth aceitando os endereços de preview.
  Precisa de mudança de código e de spec própria.
- Rota de saúde que consulte o banco, para o monitor externo.

## Fontes

- Vercel: [regiões das funções](https://vercel.com/docs/functions/configuring-functions/region),
  [lista de regiões](https://vercel.com/docs/regions),
  [cabeçalhos de pedido (`x-forwarded-for`)](https://vercel.com/docs/headers/request-headers),
  [Blob](https://vercel.com/docs/vercel-blob),
  [domínio por ramo do Git](https://vercel.com/docs/domains/working-with-domains/assign-domain-to-a-git-branch),
  [proteção de deploy](https://vercel.com/docs/deployment-protection),
  [pool de conexões no Fluid Compute](https://vercel.com/kb/guide/efficiently-manage-database-connection-pools-with-fluid-compute).
- Neon: [regiões](https://neon.com/docs/introduction/regions),
  [pooling](https://neon.com/docs/connect/connection-pooling),
  [papéis e `neon_superuser`](https://neon.com/docs/manage/database-access),
  [planos](https://neon.com/docs/introduction/plans),
  [integração com a Vercel e ramos por preview](https://neon.com/docs/guides/vercel-native-integration-previews),
  [conexão a partir da Vercel](https://neon.com/docs/guides/vercel-connection-methods).
- Resend: [domínios](https://resend.com/docs/dashboard/domains/introduction),
  [regiões](https://resend.com/docs/dashboard/domains/regions),
  [registros DNS (exemplo na Vercel)](https://resend.com/docs/guides/dns/vercel).

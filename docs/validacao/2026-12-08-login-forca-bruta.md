# Validação: o login resiste a força bruta?

Data: 2026-12-08/09 · main `82c04cd` · better-auth **1.7.14** (instalado) · Next.js 16.4.6
Só validação: nenhum código do app foi alterado. Tudo rodou local (Docker Postgres, `pnpm build` +
`next start`, NODE_ENV=production). E-mails gravados em arquivo (`MAILER=file`); no teste de tempo, uma
"Resend" falsa local (`scripts/fake-resend.mjs`), sem nenhum envio real.

## Resposta curta

Não resiste. **As telas do app (entrar, esqueci a senha, criar conta, aceitar convite) não têm limite
nenhum**, nem com uma só instância: 100 senhas erradas, 100 de 100 recusadas só como "senha incorreta",
nenhum 429. O limite do Better Auth existe, mas só vale na rota HTTP `/api/auth/*`, que as telas não
usam: as ações de servidor chamam `auth.api.signInEmail(...)` direto, e o limitador do Better Auth roda
só no `handler` (roteador). Na rota HTTP, o limite é por IP e por instância, em memória.

## Montagem

| Peça | O quê |
|---|---|
| Instâncias | `next start` nas portas 3001 e 3002 (mesmo build, mesmo banco) |
| Balanceador | `scripts/lb.mjs`: round-robin; como a Vercel, **descarta** o `X-Forwarded-For` do cliente e grava o IP do cliente. Para simular IPs diferentes, o teste manda `X-Sim-Ip`, que só o balanceador entende |
| 3000 → 3001+3002 | duas instâncias (item 2) · 3010 → 3001 uma instância (itens 1, 3, 4) |
| 3011 → 3003 | instância com `MAILER=resend` apontada para a Resend falsa (250 ms) |
| 3012 → 3004 | instância com `BETTER_AUTH_URL=https://…` para ver os cookies como na Vercel |
| Ações de servidor | `scripts/capture.mjs` preenche o formulário real no Chromium e grava a requisição; `scripts/lib.mjs` reenvia trocando os campos |

## Onde o limite roda (fonte em node_modules, 1.7.14)

- `better-auth/dist/api/index.mjs`: `onRequestRateLimit` é chamado só no `onRequest` do `createRouter`, isto é,
  em requisições HTTP que passam por `auth.handler` (`app/api/auth/[...all]/route.ts`). Chamadas
  `auth.api.*` feitas pelo servidor não passam por ali.
- `better-auth/dist/api/rate-limiter/index.mjs`: chave = `IP|caminho`; regras padrão: `/sign-in*`,
  `/sign-up*`, `/change-password*`, `/change-email*` → **3 em 10 s**; `/request-password-reset`,
  `/forget-password*`, `/send-verification-email` → **3 em 60 s**; o resto 100 em 10 s.
  Armazenamento padrão `memory` (um `Map` do módulo, por processo). Também existe `"database"`, com
  operação atômica (`incrementOne` condicional), e `customStorage` com `consume`.
- `create-context.mjs`: `enabled` padrão = `isProduction`.
- `@better-auth/core/dist/utils/ip.mjs`: IP vem de `x-forwarded-for`; sem `trustedProxies`, só é aceito
  se tiver **um único** valor. Sem IP em produção, todos caem num balde só (`no-trusted-ip`).
- A Vercel sobrescreve o `X-Forwarded-For` com o IP do cliente (documentação:
  https://vercel.com/docs/headers/request-headers), então lá o IP não é forjável. Rodando `next start`
  exposto sem proxy, ele é: com `X-Forwarded-For` trocado a cada pedido, 8 de 8 passaram sem 429.

## 1. Força bruta no login, uma instância (`t1.mjs`, `t1b.mjs`, `t-vazao.mjs`)

| Caminho | Mesmo IP, 100 senhas erradas | 100 IPs diferentes |
|---|---|---|
| Tela `/entrar` (ação de servidor) | 1-100: "E-mail ou senha incorretos." **nenhum 429** | 1-100: recusa, nenhum 429 |
| API `POST /api/auth/sign-in/email` | 1-3: 401 · **4-100: 429** (`X-Retry-After: 10`) | 1-100: 401, nenhum 429 |

- **Quando começa:** na API, na 4ª tentativa em 10 s do mesmo IP. Na tela, nunca.
- **Quanto dura:** 10 s contados da última tentativa aceita (medido: liberou 10,04 s e 10,23 s depois do
  1º 429). As tentativas recusadas não estendem a janela. Isso dá 0,3 tentativa/s por IP por instância
  (~26 mil por dia por IP).
- **Vazão pela tela:** uma máquina, 16 conexões, uma instância (4 CPUs): **56 senhas/s ≈ 4,9 milhões por
  dia**, todas aceitas para teste.
- **Sem bloqueio de conta:** depois de mais de 200 senhas erradas, a senha certa entrou na hora.

## 2. Duas instâncias atrás do balanceador (`t2.mjs`, `t2b.mjs`)

Mesmo IP, API, 100 pedidos alternando entre as instâncias:

| Rota | Aceitas por instância | 429 por instância |
|---|---|---|
| `/sign-in/email` | 3001: 3 · 3002: 3 | 47 · 47 |
| `/request-password-reset` | 3001: 3 · 3002: 3 → **6 e-mails** no minuto | 47 · 47 |

O limite **não vale entre instâncias**: cada uma conta sozinha, e o total é 3 × número de instâncias.
Reiniciar a instância zera o contador do processo (na Vercel, cada instância nova ou fria começa do zero).

## 3. Esqueci a senha, cadastro e convite (`t3.mjs`, uma instância)

| Teste (100 pedidos) | Resultado |
|---|---|
| Esqueci a senha, tela, mesmo IP | 100 × 200 → **100 e-mails para a vítima em 2,1 s** |
| Esqueci a senha, tela, 100 IPs | 100 × 200 → 100 e-mails |
| Esqueci a senha, API, mesmo IP | 3 × 200, depois 429 (`Retry-After 60`) → 3 e-mails |
| Esqueci a senha, API, 100 IPs | 100 × 200 → 100 e-mails |
| Cadastro, tela, mesmo IP | 100 × redirect para `/estoque/itens` → **100 restaurantes criados em 12 s** |
| Cadastro, API `/sign-up/email`, mesmo IP | 3 × 200, depois 429 |
| Cadastro, API, 100 IPs | 100 × 200 → contas **sem restaurante** (banco: 103 usuários sem vínculo) |
| Aceitar convite, tela, token inventado | 100 × "convite inválido", nenhum 429 |
| Página `/convite/<token inventado>` | 100 × 200, nenhum 429 |

O token de convite tem 256 bits (`src/infra/tokens.ts`, `randomBytes(32)`), então adivinhar é inviável
mesmo sem limite; o risco ali é só carga no banco.

## 4. Login revela quais e-mails têm conta? (`t4.mjs`, `t4b.mjs`; 60 de cada, intercalados)

| Caminho | Com conta | Sem conta | Igual? |
|---|---|---|---|
| Login tela | "E-mail ou senha incorretos.", mediana 67,8 ms | mesma mensagem, 67,5 ms | **Sim** |
| Login API | 401 `INVALID_EMAIL_OR_PASSWORD`, 67,6 ms | idem, 68,1 ms | **Sim** |
| Esqueci a senha, e-mail em arquivo | mesma resposta, 4,7 ms | 5,1 ms | Sim |
| Esqueci a senha, **Resend falsa 250 ms (como produção)** | **259,9 ms** (mín 257,6) | **8,7 ms** (máx 15,1) | **Não** |
| Cadastro tela com e-mail existente | "Este e-mail já está cadastrado." | — | Revela |
| Cadastro API com e-mail existente | 422 `USER_ALREADY_EXISTS…` | — | Revela |

O login está bom: o Better Auth calcula um hash falso quando o e-mail não existe. No "esqueci a senha",
o Better Auth aguarda o envio (`runInBackgroundOrAwait` sem `advanced.backgroundTasks`), e o
`ResendMailer` espera a resposta da Resend: em produção, o tempo diz se o e-mail tem conta.

## 5. Cookies e sessão (`t5.mjs`, `t5b.mjs`)

| `BETTER_AUTH_URL` | Set-Cookie (tela e API) |
|---|---|
| `http://localhost:3000` | `better-auth.session_token=…; Max-Age=604800; HttpOnly; SameSite=Lax` (sem Secure) |
| `https://…` (como na Vercel) | `__Secure-better-auth.session_token=…; Max-Age=604800; Secure; HttpOnly; SameSite=Lax` |

- Secure depende só de a URL ser https (`cookies/index.mjs`); em produção está certo.
- Duração: 7 dias (banco: `expires_at - created_at = 7 days`), renovada a cada uso depois de 1 dia
  (`updateAge` padrão 86400). Na prática, quem usa todo dia nunca sai. *Correção de 2026-12-25: só o
  banco era renovado; o cookie ficava com a data do login e a pessoa saía no 7º dia. Corrigido e
  testado, ver ADR 0003.*
- **Redefinir a senha não derruba as outras sessões:** sessão aberta antes, senha redefinida (200),
  e a sessão antiga continuou válida (`revokeSessionsOnPasswordReset` padrão `false`).

## Achado extra: erro 500 em vez de "senha incorreta" (`t-ordem.mjs`)

Instância reiniciada 4 vezes. Se a **primeira** requisição do processo é pela tela, senha errada mostra a
mensagem. Se a primeira é qualquer `/api/auth/*` (por exemplo, o link do e-mail de redefinição,
`/api/auth/reset-password/<token>`), **toda** senha errada pela tela passa a dar **500** daquela
instância em diante:

```
1ª requisição pela tela: login errado → recusa; depois de uma chamada à API → recusa
1ª requisição pela api:  login errado → 500;     depois de uma chamada à API → 500
```

Log: `⨯ [Error [APIError]: Invalid email or password] … digest: '1673099679'`. A causa provável: o
`serverDeps()` fica guardado em `globalThis` por quem chega primeiro. Quando é a rota da API, o objeto
usa a cópia do `better-auth` do pacote da rota, e o `e instanceof APIError` da ação (outra cópia do
módulo) dá falso. O mesmo `instanceof` está em `resetPasswordAction` e em `auth-service.ts`
(`EMAIL_IN_USE`, `WEAK_PASSWORD`). Esses dois não foram testados, mas devem falhar do mesmo jeito.
`better-auth/api` exporta `isAPIError`, que não depende da cópia.

## Tabela de achados

| # | Gravidade | Achado | Evidência |
|---|---|---|---|
| 1 | **Alta** | Telas de entrar, esqueci a senha, criar conta e aceitar convite sem nenhum limite: as ações chamam `auth.api.*`, que não passa pelo limitador | 100/100 sem 429; 56 senhas/s ≈ 4,9 mi/dia de uma máquina (itens 1 e 3) |
| 2 | **Alta** | "Esqueci a senha" pela tela enche a caixa de qualquer pessoa e gasta a cota e a reputação do domínio na Resend | 100 e-mails para a vítima em 2,1 s (item 3) |
| 3 | Média | Limite da API em memória, por instância: na Vercel vale 3 × instâncias e zera em instância nova | 3 + 3 aceitas em 2 instâncias; reinício zera (item 2) |
| 4 | Média | Limite só por IP, nunca por conta: muitos IPs testam a mesma conta sem freio; nenhum bloqueio de conta | API 100 IPs: 100/100 sem 429; senha certa entra após 200+ erradas |
| 5 | Média | "Esqueci a senha" revela pelo tempo se o e-mail tem conta, quando o envio é real | 259,9 ms × 8,7 ms com Resend simulada (item 4) |
| 6 | Média | Sessões continuam válidas depois de redefinir a senha (quem roubou a sessão continua dentro) | `t5b.mjs`: sessão antiga válida após reset 200 |
| 7 | Média (defeito) | Senha errada vira erro 500 na instância cuja 1ª requisição foi `/api/auth/*` | 2 de 2 reinícios reproduziram; log `APIError` |
| 8 | Baixa | `/api/auth/sign-up/email` aberto: cria contas sem restaurante, por fora do `signUpRestaurant` | 103 usuários sem vínculo no banco |
| 9 | Baixa | Cadastro diz "Este e-mail já está cadastrado." (enumeração; aceitável se houver limite) | item 4 |
| 10 | Baixa / informativo | Sem IP confiável, o limite vira um balde único para todos; `next start` exposto sem proxy aceita `X-Forwarded-For` forjado. Na Vercel o cabeçalho é sobrescrito | `ip.mjs`; 8/8 sem 429 trocando o cabeçalho |
| 11 | OK | Login: mesma mensagem e mesmo tempo para e-mail com e sem conta | 67,8 × 67,5 ms (tela) |
| 12 | OK | Cookie de sessão HttpOnly, SameSite=Lax, Secure + prefixo `__Secure-` em https; 7 dias | item 5 |
| 13 | OK | Token de convite de 256 bits, de uso único e com validade | `tokens.ts`, `accept-invitation.ts` |

## Proposta de configuração (não implementada)

### A. Ligar o limite do Better Auth com armazenamento no Postgres

```ts
// src/infra/auth/auth.ts (proposta)
betterAuth({
  // ...
  database: drizzleAdapter(cfg.db, {
    provider: "pg",
    schema: { user, session, account, verification, rateLimit: schema.rateLimits },
  }),
  rateLimit: {
    enabled: true,          // também fora de produção, para os testes verem o 429
    storage: "database",    // um contador só para todas as instâncias
    modelName: "rateLimit",
    window: 60,
    max: 60,                // padrão das demais rotas /api/auth/*
    customRules: {
      "/sign-in/email":          { window: 60,   max: 5 },   // por IP
      "/request-password-reset": { window: 3600, max: 5 },   // por IP
      "/reset-password":         { window: 600,  max: 10 },
      "/reset-password/*":       { window: 600,  max: 20 },  // link do e-mail (GET)
      "/get-session":            false,                       // leitura frequente; sem custo
    },
  },
  disabledPaths: ["/sign-up/email"],   // cadastro só pelo app (signUpRestaurant chama auth.api, que não é afetado)
  advanced: {
    ipAddress: { ipAddressHeaders: ["x-forwarded-for"] },     // a Vercel sobrescreve; não forjável lá
    // ...
  },
  emailAndPassword: {
    // ...
    revokeSessionsOnPasswordReset: true,
  },
});
```

Tabela nova (migração Drizzle), no formato que o adaptador espera:
`rate_limit (id text pk, key text not null unique, count integer not null, last_request bigint not null)`.
O índice único em `key` é necessário: o código da 1.7.14 trata corrida no `create` relendo a linha.
O papel `app_login` precisa de SELECT/INSERT/UPDATE/DELETE nela (sem RLS: é global, não por
restaurante). Custo: 1 a 2 consultas a mais por pedido em `/api/auth/*`; a limpeza de linhas vencidas
já é feita pelo próprio Better Auth.

### B. Limitar também as telas (sem isso, A não fecha o achado 1)

O limitador do Better Auth não roda em `auth.api.*`. Há dois caminhos; recomendo o 1:

1. **Limitador do app, no mesmo Postgres**, chamado no início de cada ação pública
   (`signInAction`, `requestPasswordResetAction`, `resetPasswordAction`, `signUpAction`,
   `acceptInvitationAction`): uma porta `RateLimiter.consume(key, {window, max})` na camada de aplicação,
   implementada em `infra` com `INSERT … ON CONFLICT (key) DO UPDATE` atômico. Pode usar a mesma tabela
   `rate_limit`, com prefixo próprio na chave (`app:`). Resposta ao estourar: mensagem em português com o
   tempo de espera ("Muitas tentativas. Tente de novo em N minutos."), sem dizer se o e-mail existe.
2. Fazer as ações chamarem o `auth.handler` com uma `Request` montada (e então A cobre tudo). É mais
   frágil: perde a tipagem e repassa cabeçalhos à mão.

Limites sugeridos para as telas (IP vem de `x-forwarded-for`, como em `_session.ts`):

| Ação | Por IP | Por e-mail / alvo | Observação |
|---|---|---|---|
| Entrar | 10 / 5 min | 10 falhas / 15 min, depois espera crescente (1, 5, 15 min) | conta só falhas; sem bloqueio permanente, para ninguém travar a conta de outra pessoa |
| Esqueci a senha | 5 / hora | **3 e-mails / hora por destinatário** | protege a caixa da vítima mesmo de muitos IPs; mesma resposta sempre |
| Redefinir senha (token) | 10 / 10 min | — | |
| Criar conta | 5 / hora | — | considerar captcha (Turnstile) se aparecer abuso |
| Aceitar convite | 20 / 10 min | — | token já é forte; é só contra carga |

### C. Outros ajustes ligados aos achados

- **Achado 5 (tempo do "esqueci a senha"):** enviar o e-mail fora da resposta:
  `advanced.backgroundTasks.handler = waitUntil` (`@vercel/functions`), ou fila. Assim os dois casos
  respondem no mesmo tempo.
- **Achado 7 (500):** trocar `e instanceof APIError` por `isAPIError(e)` de `better-auth/api` nos três
  lugares, com um teste que reproduza a ordem "API primeiro, depois tela".
- **Achado 3 depois de A:** teste de integração com duas instâncias de `createAuth` no mesmo banco,
  provando que a 6ª tentativa recebe 429 nas duas.
- Sessão de 7 dias com renovação diária: fica como está. Rever se houver tablets compartilhados.

## Scripts

Em [scripts/validacao/login-forca-bruta/](../../scripts/validacao/login-forca-bruta/): `lb.mjs` (balanceador), `capture.mjs` e `capture-invite.mjs` (capturam as ações),
`lib.mjs`, `t1*.mjs` (item 1), `t-vazao.mjs`, `t2*.mjs` (item 2), `t3.mjs` (item 3), `t4*.mjs` e
`fake-resend.mjs` (item 4), `t5*.mjs` (item 5), `t-ordem.mjs` (erro 500). Rodam de dentro de uma pasta do
repositório (usam `@playwright/test` dele), com o app no ar e `.mail` como pasta de e-mails.

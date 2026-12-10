# Plano técnico: 027 — Avisar quando o sistema der erro

**Spec**: [spec.md](spec.md) · **ADR**: [0009](../../docs/sistema/adr/0009-monitoramento-de-erros.md) ·
**Data**: 2026-12-10

## Resumo

Sentry (plano Developer, gratuito, região EU) recebe os erros **só pelo servidor**, pelo SDK
`@sentry/nextjs` iniciado em `instrumentation.ts` sem o `withSentryConfig` (nada é injetado no
navegador). O navegador tem um ouvinte de poucas linhas em `instrumentation-client.ts` que manda o
erro para `POST /api/erros` com `navigator.sendBeacon`. Toda limpeza de dados pessoais é nossa,
em funções puras do domínio, e roda antes de qualquer envio; o `beforeSend` do Sentry passa a mesma
limpeza de novo (defesa em profundidade).

## Pesquisa e decisões (R1–R9)

- **R1 Serviço.** Comparação no ADR 0009. Vercel Hobby não tem alerta nem drain e guarda o log por
  1 hora; alerta de erro na Vercel exige Pro + Observability Plus e é estatístico (sem "erro novo"
  nem "N em 5 minutos") e não vê o navegador. Sentry Developer: 5 mil erros por mês, 1 usuário,
  30 dias, alerta por e-mail, dados em Frankfurt. Escolhido por Ademir em 2026-12-10.
- **R2 Servidor.** `instrumentation.ts`: `register()` inicia o Sentry só no runtime `nodejs` e só com
  `SENTRY_DSN`. `onRequestError` (Next 16, `node_modules/next/dist/docs/.../instrumentation.md`) recebe
  `routeType` (`render`, `route`, `action`, `proxy`) e `routePath` (o padrão da rota, ex.
  `/c/[code]`), que vira a **tela**. Opções: `sendDefaultPii: false`, `maxBreadcrumbs: 0`,
  `tracesSampleRate: 0`, `beforeSend: scrubEvent`. O envio espera `flush(2000)` (função serverless
  congela depois da resposta).
- **R3 Restaurante.** O `onRequestError` não roda dentro da renderização, então não tem o contexto da
  tela. Ele lê os cookies dos cabeçalhos e resolve o restaurante: sessão do Better Auth →
  `membershipForUser`; senão cookie do tablet ou do celular → `menuAccessByTokenHash`. Só roda quando
  há erro, com prazo de 1,5 s; banco fora do ar vira restaurante "desconhecido" e o erro sai assim
  mesmo.
- **R4 Navegador.** `src/lib/error-beacon.ts` (instalado por `instrumentation-client.ts`): ouve
  `error` e `unhandledrejection`. Sem `error.tsx` no app, erro de renderização no React chega como
  `error` da janela (Next chama `reportError`, `error-boundary-callbacks.js`). Quem criar um
  `error.tsx` precisa chamar o envio dentro dele (regra em `09-monitoramento-de-erros.md`). Descarta
  erro com `digest` (veio do servidor, que já avisou) e "Script error." de outra origem (extensões).
  Até 5 envios por página, sem repetir mensagem. Manda `{ message, stack, path, kind }`.
- **R5 Rota `/api/erros`.** Lê no máximo 8 KB, valida com Zod, conta no limitador da 023
  (`clientErrorByIp`: 30 por IP a cada 5 minutos), resolve o restaurante pelos cookies (R3) e repassa
  ao Sentry. Responde sempre 204, até quando descarta (não revela nada a quem testa a rota).
- **R6 Limpeza** (`src/domain/monitoring/scrub.ts`, puro): `scrubPath` troca o segmento depois de
  `/c/`, `/m/`, `/t/`, `/cardapio/comanda/`, `/cardapio/qr/`, `/convite/` e `/fotos/` pelo nome do
  parâmetro, UUID por `[id]` e corta o `?`; `scrubText` tira e-mail, texto entre aspas, `(chave)=(valor)`
  do Postgres, valores em reais, números com 6 dígitos ou mais e sequências com cara de token
  (20+ caracteres de base64url). `scrubEvent` (infra) aplica isso à mensagem, às exceções, à pilha, ao
  `request.url`, apaga `request.headers`, `cookies`, `data`, `query_string`, `user` e `breadcrumbs`.
- **R7 Alertas.** Configurados no painel do Sentry (não há o que versionar no plano gratuito): regra
  de problema "novo problema criado" → e-mail; regra "mais de 10 eventos em 5 minutos" → e-mail.
  Passo a passo em `docs/sistema/09-monitoramento-de-erros.md`.
- **R8 Erro de teste.** Ação `monitoring.test_error` na matriz (só o gerente). Tela
  `/equipe/monitoramento`, Server Action `triggerTestErrorAction` → caso de uso `triggerTestError`
  (`authorize` e depois `throw new MonitoringTestError()`). O erro passa pelo `onRequestError`
  (tipo ação), o mesmo caminho de um erro real. O botão chama a ação com `await` dentro de um
  `try`, então a tela não quebra e mostra a confirmação.
- **R9 Peso.** `instrumentation-client.ts` entra em toda página: o ouvinte fica abaixo de 1 kB sem
  compressão. Medido com `scripts/perf/js-weight.mjs` antes e depois (seção 6).

## Constituição

- Domínio puro: limpeza em `src/domain/monitoring`, sem rede nem data.
- TDD: cada arquivo novo tem teste antes. Sem migração.
- Simplicidade: nenhum serviço novo além do Sentry; nenhuma tabela nova.

## Testes

- Unidade: `scrubPath`, `scrubText` (cada caso da US3); `scrubEvent`; ouvinte do navegador (jsdom:
  descarta `digest`, limite de 5, sem repetir); leitura do corpo de `/api/erros` (tamanho, Zod);
  `toReport` do `onRequestError` (tipo, tela, restaurante).
- Integração (Postgres real): restaurante pelo cookie da sessão, do tablet e do celular; limite por IP
  da rota; `triggerTestError` lança para o gerente e recusa (e audita) outro papel.
- Ponta a ponta: erro no navegador chega ao repórter de arquivo (`ERROR_REPORTER=file`); botão de
  teste do gerente.

## 6. Peso do JS (NFR-001)

`main` em `fcf4cc5` (porta 3001) e o ramo (porta 3000), mesmo computador e mesmo banco, os dois
restaurantes de `scripts/perf/comandas.mjs`, gerente da Conta por mesa (tablet e celular com os
cookies deles). JS de cada tela em bytes, sem compressão e transferido (primeira carga, gzip):

| Tela | Sem compressão antes | Depois | Diferença | Transferido antes | Depois | Diferença |
|---|---|---|---|---|---|---|
| `/pedidos/lancar` | 566.504 | 568.109 | +1.605 | 179.988 | 180.822 | +834 |
| mesa do Lançar pedido | 613.989 | 615.653 | +1.664 | – | – | – |
| `/pedidos/cozinha` | 538.010 | 539.625 | +1.615 | – | – | – |
| `/pedidos/garcom` | 531.521 | 533.117 | +1.596 | – | – | – |
| `/caixa` | 607.869 | 609.567 | +1.698 | – | – | – |
| tablet `/cardapio` | 598.802 | 600.389 | +1.587 | 191.453 | 192.291 | +838 |
| celular `/c/{código}` | 598.802 | 600.389 | +1.587 | 191.453 | 192.291 | +838 |

O transferido só vale na primeira tela aberta (as outras já têm os arquivos no cache). O ouvinte
são 919 bytes do arquivo principal; os outros ~700 bytes são os identificadores dos módulos que o
Turbopack renumera em todos os arquivos quando entra um módulo novo (+9 a +344 bytes por arquivo,
sem código novo). Nenhum arquivo novo nas telas.

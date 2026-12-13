# Monitoramento de erros (spec 027)

Quando o sistema dá erro, o Sentry manda um e-mail para o dono. Decisão e comparação no
[ADR 0009](adr/0009-monitoramento-de-erros.md).

## Como o erro chega

```text
navegador ──(sendBeacon)──► POST /api/erros ──┐
                                               ├─► limpeza (domínio) ─► repórter ─► Sentry (EU)
Server Action / rota / tela ─► onRequestError ─┘                         │
                                                                          └─► e-mail (regras do Sentry)
```

- **Servidor**: `instrumentation.ts` exporta `onRequestError` (Next 16). O tipo vem do `routeType`
  (`action`, `route`, `render`, `proxy`) e a **tela** do `routePath` (o padrão da rota, como
  `/c/[code]`). O **restaurante** vem dos cookies (`restaurantFromHeaders` em `src/actions/_errors.ts`):
  sessão da equipe ou cookie do tablet/celular, com prazo de 1,5 s.
- **Navegador**: `instrumentation-client.ts` instala `src/lib/error-beacon.ts`, que ouve `error` e
  `unhandledrejection` da janela e manda `{ name, message, stack, path }` para `/api/erros`. Ignora erro
  com `digest` (veio do servidor), "Script error." e erros de extensão; até 5 por página, sem repetir.
- **Repórter** (`src/infra/monitoring/from-env.ts`): Sentry com `SENTRY_DSN`; arquivo com
  `ERROR_REPORTER=file` e `ERROR_DIR` (testes ponta a ponta); log do servidor no resto.

## Regras para quem mexe no código

- **Não há `error.tsx` no app.** Sem ele, erro de renderização no navegador chega ao ouvinte como
  `error` da janela (o Next chama `reportError`). Quem criar um `error.tsx` ou `global-error.tsx`
  precisa mandar o erro para `/api/erros` dentro dele, senão o erro some.
- **Rota com código ou token no caminho** (como `/c/{código}`) entra em `SECRET_SEGMENTS` de
  `src/domain/monitoring/scrub.ts`, com teste.
- Nada de `@sentry/*` em código de cliente: o JS das telas do salão não pode crescer.
- O aviso nunca derruba a tela: toda falha do envio só vai para o log.

## O que nunca sai

Código do QR (`/c/`, `/m/`, `/t/`, `/cardapio/comanda/`, `/cardapio/qr/`, `/convite/`, `/fotos/`),
ids (viram `[id]`), tudo depois do `?`, e-mails, textos entre aspas, `(coluna)=(valor)` do Postgres,
valores em reais, números com 6 dígitos ou mais, sequências com cara de token, cabeçalhos, cookies,
IP, corpo da requisição, usuário, variáveis locais e breadcrumbs.

## Ligar em produção

1. Em [sentry.io](https://sentry.io/signup/), criar a organização escolhendo a região de dados
   **European Union (Frankfurt)**. Não dá para trocar depois.
2. Criar um projeto **Next.js** e copiar o **DSN** (Settings → Projects → o projeto → Client Keys).
3. Na Vercel, em Settings → Environment Variables, criar `SENTRY_DSN` (Production; Preview se quiser)
   e publicar de novo. `VERCEL_ENV` e `VERCEL_GIT_COMMIT_SHA` já vêm da Vercel (ambiente e versão).
4. Regras de alerta (Alerts → Create Alert → Issues), as duas com ação **Send a notification to
   Member: (o dono)**, e-mail:
   - **Erro novo**: quando "A new issue is created".
   - **Rajada**: quando "The issue is seen more than **10** times in **5 minutes**". Para contar
     todos os erros juntos, use também Alerts → Create Alert → **Number of Errors**, limite 10,
     janela 5 minutos, se o plano mostrar essa opção.
5. Entrar como gerente, abrir **Equipe → Monitoramento** e tocar **Gerar erro de teste**. O
   problema "Erro de teste do monitoramento" aparece no Sentry com a tag `teste=sim` e o e-mail de
   erro novo chega em alguns minutos. Depois, marque o problema como resolvido no Sentry.

Tags de cada evento: `restaurante` (id ou `desconhecido`), `tela`, `tipo` (`action`, `route`,
`render`, `proxy`, `browser`) e `teste` (`sim`/`não`). Ambiente e versão vêm da Vercel.

## Peso no navegador

Medido com `scripts/perf/js-weight.mjs` na `main` (`fcf4cc5`) e no ramo, mesmo computador, os dois
restaurantes de `scripts/perf/comandas.mjs`: +1,6 kB sem compressão e +0,8 kB transferidos em cada
tela do salão (Lançar pedido, mesa, Cozinha, Garçom, Caixa, tablet e cardápio do celular). O ouvinte
são ~0,9 kB; o resto é a troca de identificadores dos módulos nos outros arquivos. Tabela em
[plan.md](../../specs/027-avisar-erros/plan.md#6-peso-do-js-nfr-001).

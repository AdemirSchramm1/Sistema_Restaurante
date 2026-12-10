# ADR 0009 — Monitoramento de erros com aviso por e-mail

- **Status**: aceito · **Data**: 2026-12-10 · **Feature**: [027](../../../specs/027-avisar-erros/plan.md)
- **Contexto**: até a 027, erro no restaurante só aparecia no log da Vercel e ninguém era avisado.
  O dono pediu: capturar erros do servidor (Server Actions, rotas, renderização) e do navegador, com
  o restaurante e a tela, sem dados pessoais nem segredos; e-mail quando aparece um erro novo ou quando
  passam de N erros em 5 minutos; um erro de teste só para o gerente; e nada de peso no JS das telas
  do salão. Pediu também para olhar primeiro o que a Vercel já oferece.

## Opções (pesquisa de 2026-12-10)

| | Custo | Privacidade | Esforço | Atende o pedido? |
|---|---|---|---|---|
| **(a) Só a Vercel** | Hobby: grátis, mas logs por 1 hora, sem alertas e sem drains ([logs](https://vercel.com/docs/logs/runtime), [alertas](https://vercel.com/docs/alerts), [drains](https://vercel.com/docs/drains)). Alerta de erro exige Pro (US$ 20/mês) + Observability Plus | Os dados já estão na Vercel | Nenhum código | **Não**: o alerta é estatístico (rota com 5xx acima do normal nas últimas 24 h), sem "erro novo" nem "N em 5 minutos", e não vê o navegador. Log de 1 hora no Hobby some antes de alguém olhar |
| **(b) Sentry, plano Developer** ([preços](https://sentry.io/pricing/)) | Grátis: 5 mil erros/mês, 1 usuário, 30 dias de histórico, alerta por e-mail (Slack é pago) | Empresa americana; dados em Frankfurt se a organização for criada na região EU ([local dos dados](https://docs.sentry.io/organization/data-storage-location/); não dá para trocar depois). Só recebe o que o nosso servidor manda, já limpo | Médio: SDK no servidor, ouvinte no navegador, limpeza, duas regras de alerta no painel | **Sim**: regra "problema novo" e regra de quantidade em 5 minutos, por e-mail; painel com pilha e histórico |
| **(c) Nosso: Postgres + Resend** | Grátis (Resend já usado; 3 mil e-mails/mês) | Tudo fica no nosso banco | Alto: agrupar erros, contar, mandar e-mail, sem painel | Sim, mas sem painel e com mais código para manter |

## Decisão

Opção **(b)**, escolhida pelo dono em 2026-12-10: Sentry Developer, organização na região **EU**.

- **Só o servidor fala com o Sentry.** `@sentry/nextjs` iniciado em `instrumentation.ts`
  (`register`, runtime Node, só com `SENTRY_DSN`), **sem** `withSentryConfig`: nada do SDK vai para o
  navegador. Erros de ação, rota, tela e proxy chegam pelo `onRequestError` do Next 16.
- **Navegador**: ouvinte de ~0,9 kB em `instrumentation-client.ts` que manda para `POST /api/erros`
  (nosso servidor), que limpa e repassa. O IP e o aparelho do cliente do restaurante não saem para o
  Sentry.
- **Limpeza nossa, antes de sair** (`src/domain/monitoring/scrub.ts`), e de novo no `beforeSend`.
  `dataCollection` do SDK todo desligado (usuário, cookies, cabeçalhos, corpos, query, variáveis
  locais, linhas de código), sem breadcrumbs e sem traces.
- **Alertas** no painel do Sentry: problema novo → e-mail; mais de **10** eventos em 5 minutos →
  e-mail. Passo a passo em [09-monitoramento-de-erros.md](../09-monitoramento-de-erros.md).

## Consequências

- Sem `SENTRY_DSN` o sistema funciona igual e os erros só vão para o log do servidor.
- Cota de 5 mil erros/mês: a rota `/api/erros` aceita 30 avisos por IP a cada 5 minutos e o
  navegador manda no máximo 5 por página, sem repetir mensagem. Um erro em laço no servidor ainda
  pode gastar a cota; o Sentry descarta o excesso (não cobra no plano grátis) e o painel mostra.
- Mapas de código (source maps) não são enviados: a pilha do navegador aponta para o JS minificado.
  Enviar pede `withSentryConfig` e um token no build; fica para depois do deploy, se fizer falta.
- Um usuário só no plano grátis: o e-mail vai para o dono da conta Sentry.
- Alternativas recusadas: (a) não atende "erro novo", "N em 5 minutos" nem o navegador, e custa ~US$
  30/mês; (c) mais código para manter e nenhum painel.

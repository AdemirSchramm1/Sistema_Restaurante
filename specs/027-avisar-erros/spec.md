# Feature 027 — Avisar quando o sistema der erro

**Branch**: `claude/project-thread-1mrhwr` · **Criada**: 2026-12-10 · **Status**: implementada, aguardando revisão

**Pedido** (Ademir, 2026-12-10): "O repositório não tem monitoramento de erros: se algo quebrar no
restaurante, ninguém é avisado." Comparar opções por custo, privacidade e esforço, registrar numa ADR,
capturar erros do servidor e do navegador sem dados pessoais, avisar por e-mail, ter um erro de teste
só para o gerente e não pesar no JS das telas do salão.

Escolha do serviço: Sentry no plano gratuito, dados na Europa (Ademir, 2026-12-10, no cartão de
decisão). Comparação e motivos no [ADR 0009](../../docs/sistema/adr/0009-monitoramento-de-erros.md).

## Histórias

### US1 — Erro no servidor chega ao Sentry (P1)

1. Erro sem tratamento numa Server Action, numa rota (`app/api`, `/c`, `/m`, `/t`, `/fotos`) ou na
   renderização de uma tela no servidor vira um evento no Sentry.
2. O evento diz o **restaurante** (id), a **tela** (o padrão da rota, como `/c/[code]`), o **tipo**
   (ação, rota, tela) e a versão publicada (commit).
3. Sem `SENTRY_DSN` (desenvolvimento, testes, CI), nada sai da máquina: o erro só vai para o log.

### US2 — Erro no navegador chega ao Sentry (P1)

1. Erro sem tratamento no navegador (exceção, promessa rejeitada, tela que quebra no React) é enviado
   para o **nosso** servidor (`POST /api/erros`), que limpa e repassa ao Sentry. O navegador nunca fala
   com o Sentry: o IP e o aparelho do cliente do restaurante não saem para terceiros.
2. Erro que veio do servidor (tem `digest`) não é enviado de novo: o servidor já avisou.
3. No máximo 5 envios por carregamento de página, sem repetir a mesma mensagem.
4. A rota aceita no máximo 30 avisos por IP a cada 5 minutos e corpo de até 8 KB; acima disso
   responde igual (204) e descarta, para ninguém gastar a cota de 5 mil erros por mês.

### US3 — Sem dados pessoais nem segredos (P1)

1. O código do QR some dos caminhos: `/c/{código}`, `/cardapio/comanda/{código}`, `/cardapio/qr/{código}`,
   `/m/{código}`, `/t/{código}`, `/convite/{código}` e `/fotos/…` viram `/c/[code]` e assim por diante. Ids (UUID)
   viram `[id]`. A parte depois do `?` sai inteira.
2. Da mensagem e da pilha saem e-mails, textos entre aspas (valores digitados que o Postgres e o Zod
   repetem), pares `(coluna)=(valor)` do Postgres, números longos (telefone, CPF, cartão),
   valores em reais e sequências com cara de token.
3. Não saem cabeçalhos, cookies, IP, corpo da requisição, usuário nem rastro de navegação
   (breadcrumbs).

### US4 — Aviso por e-mail (P1)

1. O Sentry manda e-mail para o dono quando aparece um **erro novo** (problema que não existia).
2. E também quando passam de **10 erros em 5 minutos** (o N proposto; muda no painel do Sentry).
3. As duas regras estão descritas passo a passo em `docs/sistema/09-monitoramento-de-erros.md`.

### US5 — Erro de teste do gerente (P1)

1. Em **Equipe → Monitoramento**, só o gerente vê o botão **Gerar erro de teste**.
2. O botão roda uma Server Action que lança um erro de verdade (`Erro de teste do monitoramento`),
   que passa pelo mesmo caminho dos erros reais, e a tela responde "Erro de teste gerado. O e-mail do
   Sentry chega em alguns minutos."
3. Outro papel recebe "sem acesso" e a tentativa negada vai para a auditoria, como em toda ação.
4. A tela diz se o monitoramento está ligado (há `SENTRY_DSN`) ou desligado.

## Requisitos não funcionais

- **NFR-001 JS das telas do salão**: Lançar pedido, mesa, Cozinha, Garçom, Caixa, tablet e cardápio do
  celular: o ouvinte do navegador fica abaixo de 1 kB sem compressão e cada tela cresce menos de 1 kB
  transferido. Medido antes e depois com `scripts/perf/js-weight.mjs`.
- **NFR-002**: o aviso nunca derruba a tela: falha ao enviar é ignorada.

## Fora do escopo

- Envio de mapas de código (source maps) ao Sentry: pede token de build; fica para quando houver
  deploy (ADR 0009).
- Desempenho (traces), replay de sessão e alerta por Slack (Slack é pago no Sentry).
- Alertas da Vercel (exigem Pro + Observability Plus).

## Critérios de aceite

- Erro numa ação, numa rota e numa tela do servidor chama o envio com restaurante, tela e tipo.
- Erro no navegador chega a `/api/erros` e é repassado limpo; erro com `digest` não é enviado.
- Nenhum código de QR, e-mail, valor digitado, cookie ou IP no evento (teste com cada caso).
- Botão de teste só para o gerente; gera um evento marcado `teste=sim`.
- JS inicial das telas do salão: ouvinte abaixo de 1 kB; menos de 1 kB transferido a mais por tela.

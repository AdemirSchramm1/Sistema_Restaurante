# Validação da correção A4.1 (PR #62) no main

Data: 2026-12-07. Main validado: `c01af24` (PR #62 entrou como `b80011e`). Só validação: nenhum
arquivo do repositório foi alterado. Roteiros, capturas e saídas em
[validacao-a41-pr62/](../../scripts/validacao/020-a41-pr62/) (rodam da raiz do repositório).

**Ambiente:** contêiner na nuvem, Postgres 17 local (Docker), `pnpm build` + `pnpm start` com as
variáveis da CI (`.env.example`, `MAILER=file`), porta 3000. Chromium headless do Playwright,
1400×900. Restaurante criado por `scripts/perf/comandas.mjs` (modo Mesa), com 300 pedidos clonados
do pedido 2 (`clone.sql`). Cada caso abre um contexto novo do navegador e usa pedidos que ainda não
tinham passado pela cozinha.

**Resumo:** 4 OK e 1 com problema. O aviso funciona sem internet, com conexão caindo, com 500 e
com resposta lenta que termina em erro. **Problema (Importante):** quando a ação não recebe resposta
nenhuma, o cartão fica preso na coluna errada sem aviso, os outros toques não chegam ao servidor e
a tela para de se atualizar. Mais 3 melhorias pequenas.

## 1. Tabela

| ID | Status | Gravidade | Evidência e notas |
|---|---|---|---|
| A4.1.1 Sem internet | OK | | `a41v.mjs offline` (`context.setOffline(true)`). **Começar preparo:** o cartão volta a Recebidos e aparece "Sem resposta do servidor: o pedido não mudou. Toque de novo." em 84-90 ms; banco `RECEIVED v1`. **Pronto:** vai a Prontos, volta a Em preparo com o aviso em 52-81 ms; banco `PREPARING v1`. **Entregue:** some e volta à lista com o aviso em 53-95 ms; banco `READY v1`. O aviso é `role="alert"` (componente `Alert`, `alert.tsx:29`), em pt-BR, dentro do cartão. Sem erro de JavaScript, a página não sai do app. Captura: `cozinha-sem-internet.png`. **Não verificado:** a fala num leitor de tela de verdade (NVDA, VoiceOver, TalkBack); não há leitor no contêiner. Verifiquei só que o nó entra com `role="alert"` (MutationObserver). Ver melhoria M1. |
| A4.1.2 Erro 500 e resposta lenta | Problema | Importante | **500** (`page.route` responde 500 à ação): os 3 botões iguais ao item 1 (aviso em 78-82 ms, banco sem mudança). **Conexão caindo** (`route.abort("connectionreset")`): igual. **Lenta, 35 s e depois 504:** o cartão fica na coluna nova por 35 s com "Pronto" desligado; aos 35,1 s aparece o aviso e o cartão volta (banco sem mudança). **Lenta, 35 s e depois sucesso:** o cartão fica na coluna nova e o banco muda aos 35 s (estado certo). **Problema: sem resposta nenhuma** (`page.route` que nunca responde): depois de 150 s o cartão ainda está em Em preparo com "Pronto" desligado, sem aviso, e o banco continua `RECEIVED v1` (captura `cozinha-sem-resposta-60s.png`, aos 60 s). Enquanto isso: (a) **outro cartão** tocado aparece em Em preparo mas o pedido não chega ao servidor por 15 s; só foi gravado quando a 1ª ação respondeu (caso `fila`: `RECEIVED v1` → `PREPARING v2` dos dois depois de soltar), porque o Next manda uma Server Action por vez; (b) **a tela para de se atualizar:** um pedido novo não apareceu em 30 s; depois do toque houve 1 checagem do carimbo aos 5 s e nenhuma outra requisição (`hang-refresh.mjs`). Nem a faixa "Sem conexão" aparece. O código não tem limite de tempo: `send` só fica esperando `await action(...)` (`optimistic-step.tsx`). Quando isso acontece de verdade (Wi-Fi que perde a rota sem derrubar a conexão, celular trocando de antena) depende do navegador e do sistema; **não verificado** num tablet nem com Vercel (o limite de tempo da função daria um 504 que o app já trata). |
| A4.1.3 Pedido cancelado em outra tela | OK | | `a41v.mjs cancelado`, cancelando direto no banco com a tela aberta e tocando em seguida. **Corrigido:** o cartão some e aparece no topo "Pedido N: Este pedido mudou em outra tela." com botão "OK" (`role="alert"`), na cozinha (Começar e Pronto) e no garçom (Entregue). "OK" fecha o aviso. Banco `CANCELLED`. Captura: `garcom-cancelado-em-outra-tela.png`. Nota: o texto não diz que foi **cancelado**, só que "mudou"; o motivo real (cancelado, entregue por outro garçom) não aparece. Ver M3. |
| A4.1.4 Internet volta | OK | | `a41v.mjs volta` e `volta.mjs` (4 repetições com 1 e com 2 toques sem internet). Depois de `setOffline(false)` e 1 s, o mesmo cartão, sem recarregar: Começar → banco `PREPARING v2`, Pronto → `READY v2`, Entregue → `DELIVERED v2`; 8 de 8 repetições certas. O aviso antigo some quando o novo toque é aceito (~105 ms). Nota: até o próximo toque o aviso "Sem resposta…" continua no cartão, mesmo com a internet de volta e a tela atualizada. Uma rodada deu erro aqui, mas foi do meu roteiro: reusei um pedido que já tinha baixa de estoque e o servidor respondeu 500 (`stock_movements_sale_once`). Isso não acontece no app, porque um pedido não volta para Recebido. Mesmo assim o app mostrou o aviso certo para esse 500 de verdade. |
| A4.1.5 Testes novos protegem? | OK | | Numa cópia (`git worktree` do main), desfiz só o commit da correção (`c579a02`, os 3 arquivos de `src/`) mantendo os testes: **5 falham** (3 em `kitchen-board.test.tsx`, 2 em `ready-list.test.tsx`) e os outros 25 passam. No main: 30 de 30. Desfazendo partes: sem o `try/catch`, 2 falham (sem conexão na cozinha e no garçom); sem o ramo `if (!r)`, 3 falham (inclui o "erro no servidor"); `StrayStepErrors` sem mostrar nada, 2 falham; o garçom sem os avisos de fora, 1 falha. Cada parte da correção tem um teste que a pega. Limites: são testes de unidade com a ação simulada (uma promessa que rejeita). Nenhum teste e2e faz o navegador ficar sem internet na cozinha, e nenhum cobre a ação sem resposta (A4.1.2). |

## 2. Problema e melhorias

### P1 (A4.1.2, Importante): ação sem resposta deixa o cartão preso e trava a tela

- **O que acontece:** se o toque não recebe resposta (nem erro), o cartão fica na coluna nova sem
  aviso. Os próximos toques parecem funcionar mas não chegam ao servidor, e a tela para de se
  atualizar até a resposta chegar.
- **Como reproduzir:** `node validacao-a41-pr62/a41v.mjs pendurado` e `... fila`, ou
  `hang-refresh.mjs`. À mão: DevTools > Network > bloquear só o POST da ação não serve (vira erro);
  é preciso uma rota que segure a requisição, como no roteiro.
- **Sugestão de correção:** um limite de tempo no `send` (por exemplo 10-15 s com
  `Promise.race`) que mostra o aviso de "Sem resposta" e volta o cartão. Atenção: a ação pode ter
  chegado ao servidor, então o aviso não pode afirmar "o pedido não mudou" nesse caso, e a fila do
  Next continua presa. O ideal é decidir antes o que a tela deve dizer ("Sem resposta; confira
  antes de tocar de novo") e se vale cortar a requisição. Teste: ação que nunca resolve → depois do
  limite, aviso no cartão.

### M1 (A4.1.1, Melhoria): cada falha cria dois avisos seguidos

- O aviso entra primeiro onde o cartão estava de forma otimista (coluna nova; no garçom, no topo
  como "Pedido N: … OK") e 2-3 ms depois o cartão volta e o aviso é criado de novo no lugar certo.
  São dois nós `role="alert"` por falha (registro `anuncios` em toda saída do `a41v.mjs`). Na tela
  não se vê, mas o leitor de tela pode falar a frase duas vezes (não verificado com leitor real).
- Causa: o erro é gravado (`setErrors`) antes de o estado otimista acabar.

### M2 (A4.1.4, Melhoria): o aviso de falha fica no cartão depois que a internet volta

- Some só no próximo toque. Pequeno: pode confundir quem olha a tela depois.

### M3 (A4.1.3, Melhoria): o aviso do pedido que sumiu não diz o motivo

- "Este pedido mudou em outra tela." aparece para pedido cancelado. Poderia dizer "foi cancelado".
  Depende de o servidor devolver a situação atual na recusa.

## 3. Não verificado

- Leitor de tela de verdade (A4.1.1): só o `role="alert"` foi conferido.
- Tablet físico, Safari/WebKit e rede móvel real; quanto tempo um navegador de verdade espera uma
  resposta que não vem; Vercel e Neon (sem deploy).

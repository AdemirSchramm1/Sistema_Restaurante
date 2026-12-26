# Validações

Relatórios das validações feitas no sistema depois que cada feature entrou na `main`. Uma validação
**não muda código**: ela roda o app de produção (`pnpm build && pnpm start`) com banco real, mede,
ataca e compara com a versão anterior, e termina num relatório com cada item OK ou Problema
(Importante ou Melhoria) e um plano de correção. As correções vieram depois, em PRs próprios.

Os relatórios estão aqui como foram escritos, com três mudanças: sem dados sensíveis (códigos de QR,
e-mails e senhas viraram variáveis de ambiente ou marcadores), sem capturas de tela (podem mostrar
códigos de QR) e com os links apontando para os scripts em [`scripts/validacao/`](../../scripts/validacao/).
Saídas brutas grandes (cobertura, relatórios do Stryker, logs) ficaram fora do repositório.

## O que foi validado

| Relatório | O que validou | Data | Commit validado | Scripts |
|---|---|---|---|---|
| [Diagnóstico de desempenho](2026-12-02-020-desempenho-diagnostico.md) | Medição das telas e ações antes da spec 020 (idas ao banco, tempo com banco a 5 e 20 ms, CPU lenta) | 2026-12-02 | `9c36187` | [020-desempenho-diagnostico](../../scripts/validacao/020-desempenho-diagnostico/) |
| [Comanda individual (021)](2026-12-03-021-comanda.md) | A feature 021 inteira: rastreabilidade, ataques no banco, volume da migração, modo mesa | 2026-12-03 | `72e61b6` (base `22bb69f`) | [021-comanda](../../scripts/validacao/021-comanda/) |
| [O que ainda não foi testado](2026-12-03-021-nao-testado.md) | Lista do que só dá para conferir em aparelho real ou em produção | 2026-12-03 | `72e61b6` | — |
| [Otimizações do PR #45 (020)](2026-12-06-020-desempenho-pr45.md) | Itens A1 a A6 da spec 020: sessão, transação, carimbo, cozinha, estoque | 2026-12-06 | `0e69d98` (PR `9c36187..22bb69f`) | [020-desempenho-pr45](../../scripts/validacao/020-desempenho-pr45/) |
| [Comanda no main (B1 a B8)](2026-12-06-021-comanda-main-3eec604.md) | Comanda e correções #48 a #60: segurança, corridas, câmera, leitor, caixa, peso do JS | 2026-12-06 | `3eec604` | [021-comanda-main-3eec604](../../scripts/validacao/021-comanda-main-3eec604/) |
| [A2.3: conexão derrubada (PR #61)](2026-12-07-020-a23-pr61-conexao-derrubada.md) | `withTenantTx` quando o banco derruba a conexão no meio da transação | 2026-12-07 | `c01af24` | [020-a23-pr61](../../scripts/validacao/020-a23-pr61/) |
| [A3.2: índice dos pedidos abertos (PR #63)](2026-12-07-020-a32-pr63-indice-pedidos-abertos.md) | Carimbo das telas com 128 mil e 500 mil pedidos, JIT desligado | 2026-12-07 | `c01af24` | [020-a32-pr63](../../scripts/validacao/020-a32-pr63/) |
| [A3.3: carimbo das telas (PR #64)](2026-12-07-020-a33-pr64-carimbo-das-telas.md) | Mudança feita numa aba aparece na outra, e o que o carimbo não vê | 2026-12-07 | `c01af24` | [020-a33-pr64](../../scripts/validacao/020-a33-pr64/) |
| [A4.1: toque sem resposta (PR #62)](2026-12-07-020-a41-pr62-toque-sem-resposta.md) | Cozinha e garçom sem internet, com erro 500 e sem resposta | 2026-12-07 | `c01af24` | [020-a41-pr62](../../scripts/validacao/020-a41-pr62/) |
| [Identidade visual OrderMenu (C1.1 a C1.3)](2026-12-07-022-identidade-visual.md) | Cores, fontes, contraste, Lighthouse e CLS da identidade nova | 2026-12-07 | `3eec604` (base `22bb69f`) | [022-identidade-visual](../../scripts/validacao/022-identidade-visual/) |
| [D1.1 a D1.4: os testes ainda protegem?](2026-12-07-d1-testes-ainda-protegem.md) | Testes antigos mudados, telas sem axe, e2e instável | 2026-12-07 | `3eec604` (desde `9c36187`) | — (só comandos do repositório) |
| [D1.1 a D1.4: revalidação no main](2026-12-25-d1-revalidacao-main-124c058.md) ([outros 99](2026-12-25-d1-revalidacao-outros-99.md)) | Os mesmos itens, refeitos depois dos PRs #65 a #100, com o axe registrado na execução | 2026-12-25 | `124c058` (desde `9c36187`) | [d1-revalidacao-124c058](../../scripts/validacao/d1-revalidacao-124c058/) |
| [Login contra força bruta](2026-12-08-login-forca-bruta.md) | Limite de tentativas no login, esqueci a senha, cadastro e convite; e a revalidação depois da spec 023 | 2026-12-08/09 | `82c04cd` | [login-forca-bruta](../../scripts/validacao/login-forca-bruta/) |
| [Cobertura de `application` e SQL](2026-12-09-cobertura-application.md) ([por arquivo](2026-12-09-cobertura-application-por-arquivo.md)) | Cobertura v8 e mutação dos casos de uso e repositórios fora dos portões | 2026-12-09 | `82c04cd` | [cobertura-application](../../scripts/validacao/cobertura-application/) |

## Testes permanentes que vieram das validações

Os roteiros de corrida e de segurança da validação da comanda no main viraram testes de integração em
[`tests/integration/validation/`](../../tests/integration/validation/). Eles rodam em toda CI (nas
partes `integracao (todos-N)`), contra o código atual, e falham se o comportamento validado mudar.

| Item | O que garante | Teste |
|---|---|---|
| B1.1, B1.2 | Com o papel da aplicação, conta, acesso e pedido de A com a comanda de B são recusados pela chave estrangeira; A não vê nem muda comanda de B | `cross-restaurant-card.test.ts` |
| B2.5 | Trocar o modo para Comanda junto com o primeiro pedido: quem chega primeiro vence, nenhuma conta fica no modo errado, o celular é encerrado e o tablet continua | `mode-switch-vs-first-order.test.ts` |
| B4.1 | Entradas forjadas nas ações do garçom e do caixa (id ou código no lugar do número, mesa ou comanda de outro restaurante, comanda inativa ou inexistente, modo errado) não gravam nada | `forged-inputs.test.ts` |
| B4.3 | Toque duplo grava um pedido; o pedido que chega junto com o fechamento nunca cai em conta fechada | `double-tap-and-close.test.ts` |
| B5.1 | O tablet só pede com o código lido da comanda: o número, em qualquer forma, é recusado | `forged-inputs.test.ts` |
| B7.2 | Dois caixas recebendo o resto da mesma comanda: um entra, o outro é recusado, nunca paga além do total | `two-cashiers-paying.test.ts` |
| B7.5 | Turno, Vendas e contas fechadas batem por forma de pagamento, no modo mesa e no modo Comanda | `shift-totals.test.ts` |

Rodar só esses testes (banco do Docker, como em [`06-ci-cd.md`](../sistema/06-ci-cd.md)):

```bash
pnpm db:up
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres \
  pnpm vitest run --project integration tests/integration/validation
```

Os testes de corrida repetem a corrida 20 ou 30 vezes com atrasos aleatórios. Quando um falha, a
mensagem traz quantas vezes cada desfecho apareceu.

## Como repetir uma validação

Os scripts de [`scripts/validacao/`](../../scripts/validacao/) rodaram contra o commit da tabela. São
registro do que foi feito, não ferramenta mantida: o código do app mudou desde então, então vários
precisam de ajuste (ids de restaurante fixos, caminhos em `/tmp`, arquivos de cookie). Para repetir:

1. Volte ao commit validado num `git worktree` (`git worktree add /tmp/val <commit>`) ou use a `main`
   para ver se o resultado ainda vale.
2. Suba o banco e o app de produção com as variáveis da CI:
   ```bash
   (nohup dockerd > /tmp/dockerd.log 2>&1 &)   # só em sessões na nuvem
   pnpm db:up && cp .env.example .env.local && pnpm db:migrate
   pnpm build && MAILER=file pnpm start
   ```
3. Monte os dados como a seção "Ambiente" do relatório descreve: o restaurante de exemplo
   (`pnpm db:seed` da branch da spec 017), `scripts/perf/comandas.mjs`, ou os `.sql` da pasta do
   script. Os cookies de sessão saem de `scripts/perf/seed-cookie.mjs` ou de
   `scripts/validacao/021-comanda-main-3eec604/zz-role-cookie.mjs`.
4. Rode os scripts na ordem da seção "Como reproduzir" (ou da coluna de evidência) do relatório. As
   instruções de cada pasta estão em [`scripts/validacao/README.md`](../../scripts/validacao/README.md).
5. Escreva um relatório novo aqui, `AAAA-MM-DD-<assunto>.md`, com data, commit validado, ambiente,
   tabela de itens e plano de correção, e acrescente a linha na tabela acima.

Scripts da validação do login usam uma conta de teste local. Defina antes, com valores inventados:
`OWNER_EMAIL`, `OWNER_PASSWORD`, `NOBODY_EMAIL` (e-mail sem conta), `INVITEE_PASSWORD`,
`BOT_PASSWORD` e `EMAIL_DOMAIN` (domínio dos e-mails gerados, como `exemplo.invalid`).

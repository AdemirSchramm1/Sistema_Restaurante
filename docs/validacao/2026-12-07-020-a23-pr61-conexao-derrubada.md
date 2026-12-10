# Validação do PR #61 (A2.3): conexão derrubada dentro do `withTenantTx`

**Versão validada:** `main` em `c01af24` (o #61 entrou no merge `7abc62e`). Código validado:
`src/infra/db/db.ts:23-49` (ouvinte em `:30-33`, retirada em `:46`, `release(destroy)` em `:47`).
**Ambiente:** Postgres 17 em Docker, banco `restaurante_test` migrado pelos testes de integração,
login `app_login_test` (RLS ligado, sem BYPASSRLS), pool `max = 10`, Node 22.23.5, `pg` 8.23.1,
`pg-pool` 3.14.0. **Nenhum código do repositório foi alterado** (os roteiros rodaram como arquivos
temporários `zz-*` na raiz e foram apagados; os mutantes do item 4 rodaram num `git worktree`
descartado).
**Roteiros e saídas:** [scripts/validacao/020-a23-pr61/](../../scripts/validacao/020-a23-pr61/).
**Controle negativo:** cada roteiro roda também com a versão de antes do #61 (`OLD=1`, cópia de
`git show 7abc62e^1:src/infra/db/db.ts`) ou sem o `client.off` (`LEAK=1`), para provar que o
roteiro enxerga o defeito quando ele existe.

**Resumo:** 3 OK e 1 Problema de gravidade Melhoria (A2.3.4): o teste do repositório cobre só um
dos momentos da queda e não falha se alguém tirar o `client.off`. A correção em si está certa.

## 1. Tabela

| ID | Status | Gravidade | Evidência e notas |
|---|---|---|---|
| A2.3.1 | OK | | `a23v-1-2.mts` (`saida-1-2.txt`). Em cada caso o fn grava uma linha em `audit_log` e a conexão cai por `pg_terminate_backend`. **No meio de uma consulta** (`pg_sleep(2)`, queda aos 100 ms): a ação recebe `Failed query: select pg_sleep(2)` em 117 ms. **Entre duas consultas**, com o fn esperando 300 ms antes da 2ª: `Failed query: select 2`; sem espera: idem, 13 ms. **Logo antes do commit**, fn retorna 300 ms depois da queda: `Client has encountered a connection error and is not queryable`; fn retorna na hora: `57P01 terminating connection due to administrator command`; commit derrubado por `idle_in_transaction_session_timeout = 100ms`: `not queryable`. Nos 6 casos: **0 erros soltos** (ouvindo `uncaughtException` e `unhandledRejection`), a linha gravada **não ficou** no banco (0), o evento `error` da conexão aconteceu (1 ou 2 por caso) e foi absorvido. **Controle (versão antes do #61):** os mesmos 6 casos dão 1 ou 2 `uncaughtException` cada (`Connection terminated unexpectedly`, `terminating connection due to administrator command`), 84 no roteiro inteiro (`saida-1-2-controle.txt`). |
| A2.3.2 | OK | | **50 quedas seguidas** (rodízio dos 6 momentos, `saida-1-2.txt`): 50/50 erros tratados, 0 linhas gravadas, `release(true)` 50/50 (espião no `release`), 50 conexões removidas do pool (evento `remove`), 0 erros soltos; depois, pool `total=0 idle=0 waiting=0` e 0 conexões no servidor. **Volta ao normal:** 320 transações, 40 por vez: 320 ok, 0 falhas, 495 ms; máximo **10** no pool e **10** no servidor (`pg_stat_activity`); 10 pids distintos e **nenhum dos 56 pids derrubados voltou a atender**. **Rajada** (`a23v-rajada.mts`, `saida-rajada.txt`): 40 transações em paralelo sem parar e, 5 vezes, todas as conexões do app derrubadas de uma vez (50 quedas): 1.495 ok, 50 erros tratados, no último 1 s sem quedas 501 ok e 0 erros, máximo 10 no pool e 10 no servidor, 0 pids derrubados reaproveitados, 0 erros soltos, 0 avisos. Nota: na versão antes do #61 o `release(true)` também acontecia (pelo `rollback` que falha, `db.ts:41-43`), e o `pg-pool` descarta sozinho uma conexão que não aceita consulta (`pg-pool/index.js:392`, `!client._queryable`). O #61 não mudou o descarte: ele tirou o erro solto. |
| A2.3.3 | OK | | `a23v-3.mts` com `node --expose-gc` (`saida-3.txt`): **1.000 transações**, 10 por vez: 345 sucessos, 300 erros no fn, 300 erros de SQL, 105 quedas de conexão (os 4 caminhos), 0 resultados inesperados. Ouvintes de `error` na hora do `release`: **0 em todos os 1.050 releases** (o do `withTenantTx` já saiu; o do pool volta dentro do `release`). Conexões ociosas no fim de cada quarto: 1 ouvinte cada (o do pool). **0 `MaxListenersExceededWarning`**, 0 avisos, 0 erros soltos. Memória (heap depois de 2 `gc()`): 16,13 → 16,61 → 16,69 → 16,85 → 16,93 MB. Para ver se isso é vazamento, **10.000 transações** (`saida-3-10mil.txt`): 16,30 → 17,32 → 18,23 → 18,42 → 18,53 MB a cada 2.500: o aumento cai de 1,0 MB para 0,1 MB por trecho (aquecimento do V8, não cresce com o número de transações); rss estável em 127 MB. **Controle sem o `client.off`** (`saida-3-controle.txt`): `MaxListenersExceededWarning: 11 error listeners added to [Client]` aparece já nas primeiras transações e cada conexão termina com 101 a 107 ouvintes. Ou seja, o roteiro pegaria o vazamento. |
| A2.3.4 | Problema | Melhoria | `tests/integration/performance/tenant-tx.test.ts:63-96` cobre **um** caso: pool de 1 conexão, queda enquanto o fn espera fora do banco (200 ms), a ação falha, nenhum `uncaughtException` (`:70`, `:86`) e a transação seguinte funciona com `totalCount = 1` (`:91`). Ele fica vermelho sem o ouvinte (mutante sem `client.on`: `expected [ …(2) ] to deeply equal []`). **O que ele não prova** (mutantes num worktree descartado): (a) **retirada do ouvinte:** sem a linha `client.off("error", onError)` os 4 testes passam; (b) **`release(true)`:** trocando `client.release(destroy)` por `client.release()` os 4 testes passam, porque o `pg-pool` descarta a conexão morta mesmo assim; (c) só testa a queda entre consultas: não testa no meio de uma consulta nem logo antes do commit; (d) o fn não grava nada, então não prova que a transação foi desfeita; (e) só ouve `uncaughtException`, não `unhandledRejection` (o Vitest reporta erro não tratado por conta própria, mas o teste não afirma isso); (f) `rejects.toThrow()` aceita qualquer erro, não confere que é o da conexão; (g) pool de 1 conexão: não testa várias quedas, rajada nem o limite de 10. |

**Não verificado:** o que a Vercel (função serverless) faz com um `uncaughtException`, porque não há
deploy; com o #61 esse erro não aparece mais nos casos testados, então o risco ficou menor. Quedas
de rede sem aviso do servidor (cabo cortado, sem pacote de fim de conexão) também não foram
testadas: o `pg_terminate_backend` avisa o cliente; uma rede que some só é percebida pelo
`keepAlive`/tempo limite do sistema, que o pool não configura.

## 2. Problema

### A2.3.4 (Melhoria): o teste não guarda a retirada do ouvinte

- **O que acontece:** se alguém apagar o `client.off("error", onError)` (`db.ts:46`), toda a
  suíte continua verde, e o app passa a acumular um ouvinte por transação em cada conexão
  (101 a 107 por conexão em 1.000 transações, com `MaxListenersExceededWarning` no log).
- **Reproduzir:** num worktree, `sed -i '/client.off("error", onError);/d' src/infra/db/db.ts` e
  `TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres npx vitest run --project
  integration tests/integration/performance/tenant-tx.test.ts`: `Tests 4 passed (4)`.
- **Correção proposta (só teste, nenhum código do app muda):** em `tenant-tx.test.ts`,
  1. depois de transações de sucesso, de erro no fn, de erro de SQL e de queda, ler
     `client.listenerCount("error")` de cada conexão ociosa (por `pool.connect()`/`release`) e
     esperar 1 (só o do pool); ou rodar ~20 transações num pool de 1 e esperar nenhum
     `MaxListenersExceededWarning`;
  2. transformar o caso de queda em `it.each` com os três momentos (no meio de `pg_sleep`, entre
     consultas, antes do commit), com o fn gravando uma linha e o teste conferindo que ela não
     ficou;
  3. ouvir também `unhandledRejection`.
  O `release(true)` não precisa de teste próprio: o `pg-pool` já descarta a conexão morta, e o
  efeito que importa (a próxima transação funciona com a conexão nova) já está no teste.

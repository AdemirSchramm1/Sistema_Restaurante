# Scripts das validações

Roteiros de medição, carga e ataque usados nas validações de [`docs/validacao/`](../../docs/validacao/).
Cada pasta corresponde a um relatório; o relatório diz o commit validado, o ambiente e o que cada
roteiro provou.

**São registro, não ferramenta mantida.** Rodaram contra o commit validado e ficam fora do lint, da
checagem de tipos e do Prettier (`eslint.config.mjs`, `tsconfig.json`, `.prettierignore`). Vários
têm ids de restaurante, de mesa ou de conta fixos no topo, caminhos em `/tmp` e arquivos de cookie:
troque pelos do seu banco antes de rodar. Os roteiros que provam comportamento do app e devem valer
para sempre viraram testes em [`tests/integration/validation/`](../../tests/integration/validation/);
os de medição que valem para qualquer versão ficam em [`scripts/perf/`](../perf/)
([`04-desempenho.md`](../../docs/sistema/04-desempenho.md)).

## Preparação comum

```bash
(nohup dockerd > /tmp/dockerd.log 2>&1 &)            # só em sessões na nuvem
pnpm db:up && cp .env.example .env.local && pnpm db:migrate && pnpm db:dev-login
pnpm build && MAILER=file pnpm start                 # app de produção na porta 3000
node scripts/perf/seed-cookie.mjs MANAGER > /tmp/cookie.txt   # cookie de sessão do gerente
node scripts/perf/latency-proxy.mjs 5442 5432 10 &   # banco a 20 ms de ida e volta, quando o relatório pede
```

Os `.mjs` rodam com `node`, os `.mts` e `.ts` com `npx tsx`, os `.sql` com `psql -f` (como `postgres`
ou como `app_login`, conforme o comentário do topo) e os `.sh` com `bash`. Quase todos rodam da raiz do
repositório, porque importam `./src/...` ou `@playwright/test` de lá.

## Pastas

| Pasta | Relatório | Como usar |
|---|---|---|
| `020-desempenho-diagnostico/` | [Diagnóstico 020](../../docs/validacao/2026-12-02-020-desempenho-diagnostico.md) | Restaurante de exemplo do `db:seed` (spec 017). `clone.sql` e `reset.sh N` deixam N pedidos abertos; `nav.mjs <base> <cookie> <cpu>`, `action.mjs`, `pronto.mjs`, `submit.mjs <base> <cpu>` medem tela e ação; `tick.mjs` captura a atualização automática e `replay.mjs` a repete; `chain.sh <cookie> <caminho>` lista as consultas por conexão. |
| `020-desempenho-pr45/` | [PR #45](../../docs/validacao/2026-12-06-020-desempenho-pr45.md) | Um roteiro por item: `a11.mjs` (sessão), `a21-uuid.mts`, `a23-pool.mts` (transação), `a32-data.sql` + `a32-hist.sql` + `a32-explain.mts` (volume e planos), `a33.mjs`, `a34.mjs` (carimbo), `a41*.mjs`, `a42.mjs` (cozinha), `a61.mjs`. `zz-val-a51/a52.test.ts` iam para `tests/integration/` só durante a validação. |
| `020-a23-pr61/` | [A2.3](../../docs/validacao/2026-12-07-020-a23-pr61-conexao-derrubada.md) | Banco dos testes de integração. `npx tsx a23v-1-2.mts`; `node --expose-gc --import tsx a23v-3.mts` (`LEAK=1` e `OLD=1` são os controles negativos); `a23v-rajada.mts`. As `saida-*.txt` são as saídas da validação. |
| `020-a32-pr63/` | [A3.2](../../docs/validacao/2026-12-07-020-a32-pr63-indice-pedidos-abertos.md) | Seção "Como reproduzir" do relatório: `extras.sql`, `a32-data.sql`, `a32-hist.sql` (128 mil), `a32-hist-500k.sql` (500 mil); `npx tsx zz-a32v.mts <banco> <new\|old> <conta aberta> 15`; `zz-jit.mts`; `http.sh`. |
| `020-a33-pr64/` | [A3.3](../../docs/validacao/2026-12-07-020-a33-pr64-carimbo-das-telas.md) | Seção 4 do relatório: `setup.mjs`, depois `t1.mjs` a `t4.mjs` e `inv*.mjs` (duas abas do Chromium); `zz-a33-explain*.mts` na raiz. Volume com os `.sql`. |
| `020-a41-pr62/` | [A4.1](../../docs/validacao/2026-12-07-020-a41-pr62-toque-sem-resposta.md) | Restaurante de `scripts/perf/comandas.mjs`, `clone.sql` para 300 pedidos; `node a41v.mjs [casos]`, `hang-refresh.mjs`, `volta.mjs <espera_ms> <vezes> <botão>`, `shots.mjs`. |
| `021-comanda/` | [Comanda 021](../../docs/validacao/2026-12-03-021-comanda.md) | `ataque-banco.sql` como `app_login`; `migracao-volume-dados.sql` num banco à parte; `carga-comanda.mjs` com o restaurante de `scripts/perf/comandas.mjs`. |
| `021-comanda-main-3eec604/` | [Comanda no main](../../docs/validacao/2026-12-06-021-comanda-main-3eec604.md) | O nome diz o item (`zz-b62.mjs` = B6.2). `zz-role-cookie.mjs <restaurante> <PAPEL>` cria o cookie; `zz-action.mjs` chama uma ação de servidor como o navegador; `b42-data.sql` monta o volume; `mig-steps.mjs` e `writer.mjs` medem a migração com escrita ao mesmo tempo; `b1-ataque.sql` precisa de `psql -v QR=<código>`; `diff.py` compara dois `next analyze`. B1.1, B2.5, B4.1, B4.3, B5.1, B7.2 e B7.5 agora são testes em `tests/integration/validation/`. |
| `022-identidade-visual/` | [Identidade visual](../../docs/validacao/2026-12-07-022-identidade-visual.md) | `lh.sh <prefixo> <cookie> <url>` (Lighthouse), `fonts.mjs`, `cls-slowfont.mjs`, `shots*.mjs`, `redtext.mjs`; `graphic.mts <repo> ...` e `usage.mts` leem o código. `qr.mjs` pega o endereço da Mesa 12. |
| `login-forca-bruta/` | [Login](../../docs/validacao/2026-12-08-login-forca-bruta.md) | Duas instâncias (`next start` nas portas 3001 e 3002) atrás de `lb.mjs`; `capture.mjs` cria a conta e grava as ações; depois `t1*.mjs` a `t5*.mjs` e `t-ordem.mjs`. `fake-resend.mjs` imita a Resend. `revalidacao-spec-023/` repete depois da spec 023. Precisa de `OWNER_EMAIL`, `OWNER_PASSWORD`, `NOBODY_EMAIL`, `INVITEE_PASSWORD`, `BOT_PASSWORD` e `EMAIL_DOMAIN` (valores inventados). |
| `cobertura-application/` | [Cobertura](../../docs/validacao/2026-12-09-cobertura-application.md) | `vitest.stryker-*.config.mts` e `stryker.app*.config.json` numa cópia do repositório; `gates.mjs` cruza arquivo × portão (`gates.json`); `unc.py` lista linhas não cobertas; `caixa-rebaixado.test.ts` é a prova do item 1. |
| `d1-revalidacao-124c058/` | [D1 no main](../../docs/validacao/2026-12-25-d1-revalidacao-main-124c058.md) | `rodar.sh static\|integ\|mut\|browser` roda e cronometra os comandos do D1.4 (tempos em `/tmp/d14/summary.tsv`). Para registrar o axe, copie `axe-hook.cjs` para `/tmp/axehook/hook.cjs` e `docker` para `/tmp/axehook/bin/docker` (calço que leva o observador para dentro da imagem das telas); depois `python3 axe-por-tela.py /tmp/axehook/e2e.jsonl /tmp/axehook/screens.jsonl`. `comparar-imagens.py <antes> <depois>` conta os pixels mudados; `outros-99.py` monta a tabela dos 99 (usa `pr-do-commit.sh`). |

# Plano: 026 — Portão de cobertura dos casos de uso e do SQL

## Desenho

- **Portão** (`vitest.config.mts`): `accessCoverage = gate("access", […])`, no mesmo formato dos
  portões das specs 018 a 021. `pnpm test:access` filtra os testes do escopo por caminho:
  `access shell screen-stamp sign-up small-operation exception-review tab-mode repositories/util`.
- **CI**: parte `acesso` na matriz do job `integracao`, com o seu PostgreSQL, em paralelo.
- **Checagem de arquivo sem portão** (`src/application/coverage-gates.test.ts`): chama a função de
  `vitest.config.mts` com cada modo, junta os `include` e confere cada arquivo com `picomatch`
  (o mesmo casador que o Vitest usa). `ports.ts` e `context.ts` só têm tipos e ficam fora. Os
  `*-input.ts` entram no portão geral da unidade.
- **Testes de falha no meio**: `tests/integration/access/faults.ts` embrulha `deps.tenant` e troca uma
  função do repositório (ex.: `members.create` lança erro). Assim os caminhos de compensação rodam
  contra o PostgreSQL de verdade, sem mock de banco.

## Custo

Medido localmente: `pnpm test:access` roda em cerca de 1 min, como `integracao (auditoria)`. O job
mais longo da CI leva ~5 min, então o tempo de parede não muda.

## Migração

Nenhuma.

## Complexity Tracking

Nenhuma violação da constituição.

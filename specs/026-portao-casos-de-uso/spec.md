# Feature 026 — Portão de cobertura dos casos de uso e do SQL

**Branch**: `claude/project-thread-67uuc3` · **Criada**: 2026-12-09 · **Status**: implementada, aguardando revisão

**Pedido** (Ademir, 2026-12-08): medir a cobertura dos casos de uso (`src/application`) e dos
repositórios SQL (`src/infra/db/repositories`), que dependem dos testes de integração. Depois do
relatório (`/mnt/project-files/medicao-cobertura-application/relatorio.md`), "pode seguir"
(2026-12-09): os testes do furo do caixa e o portão `test:access`.

## Contexto

A medição na `main` 82c04cd mostrou que:

1. Os 8 portões de 100% de `vitest.config.mts` já medem quase todo o `src/application` e os
   repositórios. Ficam de fora `src/application/access/**`, `shared.ts`, `shell.ts`,
   `screen-stamp.ts` e os repositórios `access-repositories`, `exception-review-repository`,
   `screen-stamp-repository`, `shell-repository` e `util`. O acesso tinha 88,7% de linhas e 69,6% de
   desvios na integração.
2. Tirar as três checagens de `cash.operate` de `src/application/cash/closing.ts` deixa os 797
   testes de integração verdes. Quem abriu o turno e perdeu o papel de caixa ainda contaria e
   fecharia o caixa sem essa checagem; nenhum teste protege isso.
3. Nenhum teste confere a recusa de quem não pode listar a equipe, desativar um membro ou revogar um
   convite, nem as corridas e as compensações do convite e do cadastro.
4. `members.get` e `isActiveMember` do repositório de acesso não são chamados por nenhum código.

## Histórias

### US1 — Quem perdeu o papel de caixa não mexe no caixa (P1)

1. A caixa abre o turno e o gerente tira o papel de caixa dela. Ela não vê a tela de fechar, não
   conta e não fecha o caixa (`FORBIDDEN`), mesmo tendo aberto o turno.

### US2 — Equipe e convites recusam quem não pode e aguentam corridas (P1)

1. Sem `user.manage`, ninguém lista a equipe nem desativa um membro; sem `user.invite`, ninguém lista
   nem revoga convites. A recusa fica na auditoria.
2. Trava otimista: desativar com versão velha e revogar um convite que mudou no meio dão
   `STALE_RECORD`.
3. Dois aceites do mesmo convite (ou dois cadastros com o mesmo e-mail) ao mesmo tempo: um vale, o
   outro é recusado com uma mensagem, e sobra um login e um vínculo.
4. Convite revogado enquanto alguém aceita: o aceite é recusado e o login criado no meio é apagado.
   Falha no meio do aceite ou do cadastro também apaga o login criado.
5. Validações: nome curto, senha fraca, e-mail inválido, papéis inválidos, e-mail de login sem
   restaurante (`EMAIL_IN_USE`).

### US3 — Nenhum caso de uso fica sem portão (P1)

1. `pnpm test:access` cobre 100% de linhas, desvios e funções do acesso e da base comum, somando
   unidade e integração, e roda como parte nova do job `integracao`.
2. Um teste de unidade falha se um arquivo de `src/application` ou de `src/infra/db/repositories`
   não entra em nenhum portão.

## Requisitos

- **FR-001**: portão `access` com 100/100/100 sobre `src/application/access/**`,
  `src/application/{shared,shell,screen-stamp}.ts` e os repositórios
  `{access-repositories,email-send-log,shell-repository,screen-stamp-repository,util}`.
  `exception-review-repository` entra no portão `audit`.
- **FR-002**: `src/application/coverage-gates.test.ts` confere que todo arquivo `.ts` (fora testes)
  de `src/application` e `src/infra/db/repositories` casa com o `include` de algum portão.
- **FR-003**: código morto `members.get` e `isActiveMember` sai da porta e do repositório.
- **FR-004**: nenhum outro comportamento do sistema muda.
- **FR-005** (defeito achado pelos testes novos): dois aceites do mesmo convite, ou dois cadastros
  com o mesmo e-mail, ao mesmo tempo faziam o segundo pedido estourar com erro genérico do Better
  Auth (`FAILED_TO_CREATE_USER`, tela de erro). Agora o segundo recebe `EMAIL_IN_USE` ("e-mail já
  em uso"), como no pedido feito depois.

## Fora do escopo

- Mutação de `src/application` à noite (proposta no relatório; decisão separada).
- Portão para `src/infra/db/{db,migrate,client}.ts` e `schema/`.

## Critérios de sucesso

- **SC-001**: `pnpm test:access` verde com 100% nos quatro números.
- **SC-002**: com as checagens de `cash.operate` tiradas de `closing.ts`, o teste da US1 falha.
- **SC-003**: o tempo de parede da CI não sobe (a parte nova fica abaixo do job mais longo).

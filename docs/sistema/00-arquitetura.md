# Arquitetura

> Status: decisões da feature 001 fechadas em 2026-10-31 (ver [ADRs](adr/)).

## Stack

| Camada | Tecnologia |
|---|---|
| Framework | Next.js (App Router) + React + TypeScript `strict` |
| Interface | Tailwind CSS com o tema OrderMenu (paleta do manual de marca em OKLCH, Inter e Space Grotesk) e componentes em `src/components/ui/` ([padrões do front](03-padroes-do-front.md)) |
| Banco | PostgreSQL 17 no Neon, via Vercel ([ADR 0002](adr/0002-postgres-neon.md)) |
| Acesso a dados | Drizzle ORM + drizzle-kit ([ADR 0001](adr/0001-orm-drizzle.md)) |
| Validação | Zod (entrada de formulários, Server Actions e rotas) |
| Decimais | `decimal.js` no TS; `numeric(p,s)` no PostgreSQL |
| Autenticação | Better Auth, e-mail e senha; papéis em tabelas do domínio ([ADR 0003](adr/0003-auth-better-auth.md)); e-mail confirmado para entrar, até 5 e-mails de confirmação por endereço em 30 dias ([ADR 0008](adr/0008-confirmacao-de-email.md)) |
| Testes | Vitest, Testing Library, PostgreSQL em container (Testcontainers), Playwright |
| Deploy | Vercel (preview por PR, produção na `main`) |
| CI | GitHub Actions: formatação, lint, typecheck, testes com régua de cobertura, ponta a ponta com axe |

## Camadas

```text
┌──────────────────────────────────────────────┐
│ app/  (rotas, páginas, Server Actions)       │  ← fino: valida entrada, chama aplicação
├──────────────────────────────────────────────┤
│ src/application/  (casos de uso)             │  ← orquestra: carrega, chama domínio, grava
├──────────────────────────────────────────────┤
│ src/domain/  (regras puras)                  │  ← sem banco, sem React, sem Date.now()
├──────────────────────────────────────────────┤
│ src/infra/  (banco, repositórios, integrações)│  ← SQL, ORM, NF-e, PDV
└──────────────────────────────────────────────┘
```

- **Domínio** não importa nada de `application`, `infra` ou `app`. Regra checada por lint
  (`eslint-plugin-boundaries` ou `dependency-cruiser`).
- **Casos de uso** recebem dependências (repositórios, relógio, gerador de ID) por parâmetro, o que
  permite testar com implementações em memória.
- **Server Actions / rotas** fazem só: autenticar, ler a entrada com os leitores de formulário
  (`src/application/*-input.ts`, que usam `formText`, `optionalText`, `optionalDecimal`, `isId`,
  `componentRef` e `formDataToObject` de `src/application/form-input.ts`), chamar o caso de uso,
  devolver resultado.
- **Páginas** resolvem a sessão e o contexto uma vez por carregamento (`cache()` do React) e chamam
  em paralelo os casos de uso que não dependem um do outro. Regras de desempenho em
  [04-desempenho.md](04-desempenho.md).

## Estrutura de pastas proposta

```text
app/
  (auth)/...
  (app)/estoque/
    itens/page.tsx
    movimentacoes/page.tsx
    ...
src/
  domain/
    shared/            # Decimal, Quantity, Unit, Money, Result
    inventory/
      units.ts         # conversões
      average-cost.ts
      reorder.ts       # ES, PP, par, quantidade a pedir
      cogs.ts
      recipe.ts
      expiry.ts
      *.test.ts        # testes ao lado do código
    ordering/          # pedidos pelo QR code, adicionar e tirar (009, 010)
    billing/           # conta da mesa: totais, taxa, pagamento, divisão, fechar (011)
  application/
    inventory/
      register-entry.ts
      register-exit.ts
      sales.ts         # baixa pelo pedido e cancelamento depois do preparo (011)
      ...
    ordering/
    billing/           # caixa: contas, pagamentos, fechar, contas fechadas, reabrir (011)
  infra/
    db/
      schema/          # tabelas
      migrations/
      repositories/
  actions/             # Server Actions finas (chamam application/)
  components/
    ui/                # componentes do padrão (botão, selo, aviso, cartão, tabela…)
    layout/            # casco da tela: menu lateral, cabeçalho da tela, marca
    ...                # componentes de cada módulo, com teste ao lado
  lib/                 # utilidades sem regra de negócio (contraste, filtros da URL)
tests/
  integration/         # casos de uso + banco real
  e2e/                 # Playwright
scripts/perf/          # medição de consultas e de tempo até o primeiro byte (04-desempenho.md)
docs/
specs/
.specify/
```

## Multi-tenant (SaaS)

- Toda tabela de negócio tem `restaurant_id`.
- Repositórios recebem o `restaurant_id` do usuário autenticado; nunca do cliente.
- Defesa em profundidade: Row Level Security no PostgreSQL com `app.restaurant_id` por transação
  ([ADR 0004](adr/0004-rls-tenant.md)).
- Teste obrigatório: usuário do restaurante A não lê nem grava dados do restaurante B.
- As chaves estrangeiras têm uma coluna só e o PostgreSQL confere chave estrangeira sem RLS. Por
  isso todo id que vem da tela é lido na transação do restaurante (com RLS) antes de gravar uma
  linha que aponte para ele; id de outro restaurante vira "não encontrado".
  `tests/integration/access/cross-tenant.test.ts` tenta os ids de B com o gerente de A e confere
  que nenhuma linha do banco aponta para outro restaurante.

## Permissões por papel

- A matriz papel → ação fica em `src/domain/access/permissions.ts`. Esconder botão e item de menu
  é só conforto: quem garante é o servidor.
- Toda Server Action monta o contexto com `withContext` (ou `requireContext` na tela), a partir da
  sessão; nada de papel ou restaurante vem do cliente. Exceções são as telas públicas (entrar,
  criar conta, senha, aceitar convite e o pedido pelo QR code, que usa o cookie da mesa).
- Todo caso de uso que recebe o `RequestContext` chama `authorize` (que grava a tentativa negada na
  auditoria) antes de ler ou gravar. Ajudantes que recebem `repos` rodam dentro de um caso de uso
  que já conferiu.
- `src/application/authorization-guard.test.ts` lê o código e falha se aparecer Server Action sem
  sessão ou caso de uso sem `authorize`. Tela pública nova ou ajudante novo entram na lista do
  teste, com o motivo.

## Decisões em aberto

| Decisão | Opções | Quando |
|---|---|---|
| – | – | – |

Decididas: saldo negativo em vendas é permitido com aviso no item (feature 011; ver
[estoque/03](estoque/03-movimentacoes-e-saldo.md#saldo-negativo)).

Registre cada decisão tomada como ADR curto em `docs/sistema/adr/NNNN-titulo.md`.

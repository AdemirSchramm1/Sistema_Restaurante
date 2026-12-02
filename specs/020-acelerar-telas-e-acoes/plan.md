# Plano técnico: 020 — Acelerar telas e ações da equipe

**Spec**: [spec.md](spec.md) · **Pesquisa**: [research.md](research.md) · **Branch**:
`claude/project-thread-tv442o` · **Data**: 2026-12-02

## Resumo

Menos idas ao banco em série e retorno visível antes da resposta do servidor. Nada de serviço novo,
ORM novo ou cache: só SQL em lote, menos consultas e React (`useOptimistic`, `useLinkStatus`,
`loading.tsx`).

## Contexto técnico

Next.js 16.4 (App Router, Server Actions, `refresh()`), React 19.3, Drizzle + node-postgres, RLS por
transação (ADR 0004), Better Auth 1.7, Vitest com banco real, Playwright.

## Decisões

- **D1 Baixa em lote.** `MovementRepo.lockItems(ids)` trava itens e saldos ordenados por id (3
  consultas); `insertMany`, `addToBalances` (`update … from (values …)`), `lockStockUnits` e
  `AuditRepo.recordMany` gravam tudo numa consulta cada. `recordOrderSale` e `reverseOrderSale`
  planejam no domínio como hoje (mesmas funções `planSale` e `planCancelledSale`) e gravam de uma
  vez. O saldo do item no mapa é atualizado depois de cada plano, para um item repetido ver o saldo
  certo.
- **D2 Casco numa consulta.** `ShellRepo.read({ reorder, negative, reviewsFrom })` com subconsultas;
  quem não vê o estoque não conta.
- **D3 Sessão.** `advanced.database.joins: true` no Better Auth e relações do Drizzle entre
  `sessions` e `users`: `getSession` = 1 consulta.
- **D4 Transação do restaurante.** `withTenantTx` pega uma conexão do pool, manda
  `begin; select set_config('app.restaurant_id', '<uuid>', true)` numa consulta simples (o id é
  conferido como UUID antes; nada vem do cliente) e entrega um Drizzle ligado à conexão; `commit` ou
  `rollback` no fim.
- **D5 Mesa do Lançar.** `TabRepo.openForTable(tableId)` lê a conta aberta da mesa, os pedidos e os
  pagamentos dela.
- **D6 Resposta otimista.** `useOptimistic` no `KitchenBoard` e no `ReadyList`: o pedido muda de
  coluna (ou some) no toque; a ação devolve o estado e, com erro, o `useOptimistic` volta sozinho ao
  fim da transição e o aviso aparece.
- **D7 Navegação.** `useLinkStatus` no item do menu (`aria-busy` e um indicador); `loading.tsx` em
  `app/(app)/pedidos`, `caixa` e `estoque` com um esqueleto. O `refresh()` roda numa transição, então
  o React mantém a tela antiga e não mostra o esqueleto (teste de ponta a ponta).
- **D8 Carimbo.** `GET /api/tela/carimbo?tela=…` (sessão e contexto como as telas) devolve um texto
  curto por tela, de uma consulta só com índices; o `AutoRefresh` recebe `stamp="cozinha"` e só chama
  `refreshScreenAction` quando o carimbo mudou ou passaram 60 s.

## Complexity Tracking

| Violação | Por quê | Alternativa mais simples rejeitada |
|---|---|---|
| `withTenantTx` fora da `db.transaction` do Drizzle | 1 ida a menos por transação, em toda tela e ação | Manter: custa 5 a 20 ms por transação no caminho mais longo |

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
- **D7 Navegação.** `useLinkStatus` no ícone do item do menu (`NavIcon` vira o indicador). O
  `loading.tsx` em pedidos, caixa e estoque foi feito, medido e retirado: o React segura o conteúdo
  300 ms depois de mostrar o esqueleto, e as telas rápidas ficaram ~250 ms mais lentas.
- **D8 Carimbo.** `GET /api/tela/carimbo?tela=…` (sessão e contexto como as telas) devolve um texto
  curto por tela, de uma consulta só com índices; o `AutoRefresh` recebe `stamp="cozinha"` e só chama
  `refreshScreenAction` quando o carimbo mudou ou passaram 60 s. O carimbo é `md5` de contagens e
  somas de versões do que está em aberto (pedidos na cozinha, contas abertas, pagamentos, turno),
  mais os pedidos atrasados (o "atrasado" aparece no tick seguinte) e os pratos esgotados. A
  permissão é a mesma da tela, com `can` (sem gravar negada a cada 5 s).
- **D9 Achado na medição.** Depois do casco, o caminho mais longo do garçom e do Lançar era a
  leitura dos pedidos (pedidos, linhas, adicionais, retiradas = 4 consultas) e o do caixa, as
  contas abertas (contas, pedidos, pagamentos = 3). Linhas com adicionais e retiradas vêm numa
  consulta (`json_agg`), e as contas abertas também (`readOpenTabs`, que a mesa do Lançar já usava).

## Complexity Tracking

| Violação | Por quê | Alternativa mais simples rejeitada |
|---|---|---|
| `withTenantTx` fora da `db.transaction` do Drizzle | 1 ida a menos por transação, em toda tela e ação | Manter: custa 5 a 20 ms por transação no caminho mais longo |

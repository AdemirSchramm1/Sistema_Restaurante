# Plano — 024 Desconto e cortesia na conta

**Entrada**: [spec.md](spec.md) · **Modelo de dados**: [data-model.md](data-model.md) ·
**Tarefas**: [tasks.md](tasks.md)

## Resumo

A conta ganha duas reduções que não são pagamento: **cortesia** por linha de pedido (quantidade e
motivo) e **desconto** da conta (R$ ou %, motivo). O domínio puro calcula os totais; o banco guarda
a cortesia numa tabela própria e o desconto em colunas da conta, e confere o retrato da conta
fechada. Caixa tem limite configurável; gerente não. Estoque, cozinha e pagamentos não mudam.

## Contexto técnico

Next.js (App Router), TypeScript `strict`, PostgreSQL com Drizzle, Vitest e Playwright. Dinheiro em
`Decimal`. Segue o desenho de "tirar taxa de serviço" (spec 011, US1-8): coluna na conta + evento
no histórico + auditoria + versão da conta.

## Constituição

| Princípio | Como a feature cumpre |
|---|---|
| I. Testes primeiro | Cada tarefa de código vem depois do teste que a exige (`tasks.md`) |
| II. Domínio puro | `src/domain/billing/discount.ts` (valores, validação, limite) e `tabTotals` estendido |
| III. Livro imutável | Estoque não muda. Cortesia tirada não some: a linha ganha `removed_at`/`removed_by` (só essas colunas têm `UPDATE`) |
| IV. Precisão | `numeric(12,2)`; desconto em % e serviço arredondados em centavos, meio para cima, só no fim |
| V. Rastreabilidade | Evento na conta e linha na auditoria para dar, trocar e tirar; permissão nova `tab.discount` e `tab.discount_any` |
| VI. Docs vivas | `docs/produto/pedidos/05-conta-da-mesa.md`, `07-caixa-do-dia.md`, `docs/sistema/glossario.md`, `docs/sistema/pedidos/` |
| VII. Simplicidade | Sem tabela de desconto: colunas na conta (um ativo por conta) e histórico em `tab_events` |

## Decisões

1. **Totais** (`tabTotals`): `subtotal` (pedidos não cancelados) → `courtesy` (cortesias ativas de
   pedidos não cancelados) → `base = subtotal − courtesy` → `discount` (R$ limitado à base, ou % da
   base em centavos) → `serviceCharge` sobre `base − discount` → `total = base − discount + serviço`.
   Os parâmetros novos são opcionais: quem não passa cortesia nem desconto recebe zero.
2. **Linha do pedido** é identificada por `orderId` + posição (`OrderLineView` não tem id e os testes
   das specs 009 a 022 comparam o formato exato). O repositório resolve a linha no `INSERT`.
3. **Limite do caixa**: `tab.discount_any` (só gerente) dispensa. Para o caixa, `courtesy + discount`
   depois da mudança ≤ `subtotal × limite ÷ 100` (centavos, meio para cima). Limite 0 = nada.
4. **Pago a mais**: dar cortesia ou desconto que deixe `remaining < 0` é recusado com
   `PAYMENT_EXCEEDS_REMAINING`, como tirar a taxa. Tirar cortesia ou desconto sempre pode.
5. **Retrato**: `table_tabs.discount` e `table_tabs.courtesy` (`not null default 0`); a checagem
   `table_tabs_total` passa a `total = subtotal − courtesy − discount + service_charge`. Contas
   antigas ficam com zero e continuam válidas.
6. **Relatórios**: `ClosedTabRow` e o resumo das contas fechadas ganham `discount` e `courtesy`; o
   relatório do turno soma os dois das contas fechadas no turno (consulta que já soma o serviço).
7. **Eventos**: `COURTESY_GIVEN`, `COURTESY_REMOVED`, `DISCOUNT_SET`, `DISCOUNT_REMOVED`. A checagem
   do motivo usa `kind::text`, para usar os valores novos do enum na mesma migração.

## Casos de uso (`src/application/billing/discounts.ts`)

| Caso | Entrada | Erros |
|---|---|---|
| `giveCourtesy` | `tabId`, `orderId`, `line` (posição), `quantity`, `reason`, `version` | `NOT_FOUND`, `TAB_CLOSED`, `STALE_RECORD`, `ORDER_CANCELLED`, `COURTESY_EXISTS`, `INVALID_QUANTITY`, `REASON_REQUIRED`, `NOTE_TOO_LONG`, `DISCOUNT_LIMIT`, `PAYMENT_EXCEEDS_REMAINING` |
| `removeCourtesy` | `tabId`, `courtesyId`, `version` | `NOT_FOUND`, `TAB_CLOSED`, `STALE_RECORD` |
| `setDiscount` | `tabId`, `kind`, `value`, `reason`, `version` | `INVALID_DISCOUNT`, `DISCOUNT_ABOVE_BASE`, mais os de cima |
| `removeDiscount` | `tabId`, `version` | `NOT_FOUND`, `TAB_CLOSED`, `STALE_RECORD`, `NO_DISCOUNT` |
| `setCashierDiscountLimit` | `limit`, `version` | `INVALID_LIMIT`, `STALE_RECORD` |

## Telas

- Conta aberta (`tab-detail.tsx`): botão **Cortesia** por linha (quantidade + motivo); linha com
  cortesia mostra "Cortesia · 1 de 2 · −R$ 6,00", o motivo e **Tirar cortesia**. Bloco **Desconto**
  com **Dar desconto** (R$/%, valor, motivo, prévia do total) e **Tirar desconto**. Totais com
  "Cortesias" e "Desconto" entre o subtotal e o serviço, só quando houver.
- Tela Caixa (gerente): **Desconto máximo do caixa (%)** junto da taxa.
- Contas fechadas, relatório do turno e impressão: linhas "Cortesias" e "Descontos" quando houver.

## CI

Os arquivos novos caem nos portões existentes (`test:billing` cobre `src/{domain,application,
components}/billing` e o repositório; `test:cash` cobre o relatório do turno). Nenhum job novo.

## Riscos

- Testes de formato exato (`toEqual`) dos totais e das linhas de relatório: os campos novos entram
  sempre, e os testes antigos que comparam o objeto inteiro ganham os zeros. Nenhuma asserção de
  valor muda.

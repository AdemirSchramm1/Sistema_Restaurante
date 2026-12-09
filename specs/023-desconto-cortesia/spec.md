# Feature 023 — Desconto e cortesia na conta

**Branch**: `claude/project-thread-7s6y1v` · **Criada**: 2026-12-09 · **Status**: em implementação

**Pedido do dono** (2026-12-09): fazer o item 1 da análise do que ficou fora do sistema
(`/mnt/project-files/analise-fora-de-escopo/analise.md`): desconto na conta e cortesia por item,
com motivo, controle de quem pode e registro nos relatórios. Hoje o único contorno é lançar o
desconto como pagamento **Outro**, que faz o relatório do caixa mostrar dinheiro que não entrou, ou
cancelar o pedido, que vira perda no estoque.

## Contexto

| Hoje | Spec |
|---|---|
| Conta da mesa ou da comanda: subtotal, taxa de serviço, total, pago, falta | [011](../011-fechamento-conta-mesa/spec.md), [021](../021-comanda-individual/spec.md) |
| Tirar e pôr a taxa de serviço da conta, com histórico | [011](../011-fechamento-conta-mesa/spec.md) US1-8 |
| Turno do caixa e relatório do turno | [014](../014-fechamento-caixa/spec.md) |
| Auditoria e revisão semanal das exceções | [019](../019-operacao-pequena-auditoria/spec.md) |

Desconto e cortesia **não mexem no estoque nem na cozinha**: o prato da cortesia sai e baixa o
estoque como qualquer outro. Só muda o quanto o cliente paga.

## Histórias

### US1 — Dar cortesia de um item (P1)

Como gerente ou caixa, quero marcar um item da conta como cortesia, para o cliente não pagar por
ele, sem cancelar o pedido.

**Teste independente**: conta com 2 × Refrigerante (R$ 6,00 cada) e 1 × Prato (R$ 56,00). O caixa
dá cortesia de 1 Refrigerante com o motivo "Demora na cozinha": a conta mostra subtotal R$ 68,00,
"Cortesias −R$ 6,00", serviço 10% R$ 6,20 e total R$ 68,20.

**Cenários**

1. Na conta aberta, cada linha de pedido não cancelado tem **Cortesia**. Pede a quantidade (de 1
   até a quantidade da linha, já vem a quantidade toda) e o **motivo** (1 a 140 letras).
2. Valor da cortesia = preço unitário da linha (com os adicionais) × quantidade. A linha mostra
   "Cortesia · 1 de 2 · −R$ 6,00" e o motivo.
3. **Tirar cortesia** pede confirmação e devolve o valor à conta.
4. Uma cortesia por linha. Para mudar a quantidade, tira e dá de novo.
5. Pedido cancelado depois da cortesia: a cortesia deixa de contar (o pedido já não conta).
6. Cortesia e "tirar cortesia" vão para o histórico da conta e para a auditoria, com quem, quando e
   o motivo.

### US2 — Dar desconto na conta (P1)

Como gerente ou caixa, quero dar um desconto na conta inteira, em reais ou em porcentagem, com
motivo.

**Teste independente**: conta de subtotal R$ 68,00. O gerente dá 10% de desconto com o motivo
"Cliente da casa": "Desconto 10% −R$ 6,80", serviço 10% R$ 6,12, total R$ 67,32. Depois troca para
R$ 5,00: desconto −R$ 5,00, serviço R$ 6,30, total R$ 69,30.

**Cenários**

1. **Dar desconto**: tipo **R$** ou **%**, valor e motivo (1 a 140 letras). A tela mostra o novo
   total antes de confirmar.
2. Um desconto por conta. Dar outro substitui o anterior; **Tirar desconto** pede confirmação.
3. O desconto vale sobre o subtotal **menos as cortesias** ("base do desconto").
   - Em %: de 0,01% a 100%, com até 2 casas; o valor é base × % ÷ 100, em centavos, meio centavo
     para cima, e acompanha a conta se entrar ou sair pedido.
   - Em R$: maior que zero, com até 2 casas, até a base. Se a base cair abaixo do valor (pedido
     cancelado), o desconto fica igual à base, sem ficar negativo.
4. A **taxa de serviço** é calculada sobre a base menos o desconto, como já se calcula sobre o
   consumo.
5. Desconto e "tirar desconto" vão para o histórico da conta e para a auditoria, com quem, quando,
   o tipo, o valor e o motivo.

### US3 — Limite do caixa (P1)

Como gerente, quero limitar quanto o caixa pode dar sem mim, para o desconto não virar um buraco.

**Teste independente**: com limite de 10%, o caixa dá 10% numa conta de R$ 68,00 e consegue; tenta
15% e vê "O caixa pode dar até 10% desta conta (R$ 6,80). Chame o gerente."

**Cenários**

1. Tela **Caixa**, junto da taxa de serviço (só gerente): **Desconto máximo do caixa (%)**, de 0 a
   100, com até 2 casas. Todo restaurante começa com 10%. 0 = o caixa não dá desconto nem
   cortesia.
2. O limite vale para a soma de **cortesias + desconto** da conta, comparada ao subtotal. É
   conferido a cada cortesia ou desconto dado pelo caixa.
3. O gerente não tem limite.
4. Garçom não dá desconto nem cortesia.
5. Mudar o limite vai para a auditoria.

### US4 — Ver desconto e cortesia nos relatórios (P1)

Como gerente, quero ver quanto saiu em desconto e cortesia, separado do que foi recebido.

**Cenários**

1. **Contas fechadas**: cada conta mostra o desconto e as cortesias; o resumo do período soma
   "Descontos" e "Cortesias" ao lado da taxa de serviço e do total.
2. **Relatório do turno** (e o fechamento do caixa): "Descontos" e "Cortesias" das contas fechadas no
   turno, como já aparece o serviço. O dinheiro esperado na gaveta não muda: desconto não é
   pagamento.
3. **Imprimir conta**: as cortesias na linha do item e o desconto entre o subtotal e o serviço.
4. Reabrir a conta guarda no histórico os valores de antes, com desconto e cortesias.

## Casos-limite

- Desconto ou cortesia que deixaria a conta com **pago a mais** é recusado: "Já foram pagos R$ 60,00
  e, com o desconto, a conta fica em R$ 55,00. Tire um pagamento antes." (como tirar a taxa).
- Duas telas mexendo na mesma conta: a segunda recebe "A conta mudou. Confira de novo." (versão da
  conta).
- Conta fechada não aceita desconto nem cortesia; reaberta, aceita de novo.
- Conta com tudo em cortesia e desconto de 100%: total R$ 0,00; fecha sem pagamento, como a conta
  toda cancelada.
- Conta sem taxa de serviço (restaurante sem taxa ou taxa tirada): desconto e cortesia funcionam
  igual, sem a linha do serviço.
- Linha com cortesia em pedido ainda na cozinha: pode, a cortesia não depende da situação do
  pedido (só não vale em cancelado).

## Requisitos

- **FR-001** Cortesia por linha de pedido, com quantidade (1 até a da linha) e motivo; uma ativa
  por linha; tirar com confirmação.
- **FR-002** Desconto por conta em R$ ou %, com motivo; um ativo por conta; substituir e tirar.
- **FR-003** Totais: subtotal (pedidos não cancelados) − cortesias = base; desconto sobre a base;
  serviço sobre base − desconto; total = base − desconto + serviço. Tudo em decimal exato,
  arredondado em centavos só no desconto em % e no serviço, meio centavo para cima.
- **FR-004** Permissão nova `tab.discount`: gerente e caixa. Caixa limitado pelo "Desconto máximo
  do caixa" do restaurante (padrão 10%), sobre cortesias + desconto ÷ subtotal.
- **FR-005** Recusa se o pago passar do novo total (`PAYMENT_EXCEEDS_REMAINING`).
- **FR-006** Histórico da conta e auditoria para dar e tirar cortesia, dar, trocar e tirar
  desconto, e mudar o limite do caixa.
- **FR-007** O fechamento guarda no retrato da conta o desconto e as cortesias; o banco confere
  `total = subtotal − cortesias − desconto + serviço`.
- **FR-008** Contas fechadas, relatório do turno e impressão da conta mostram descontos e
  cortesias. O dinheiro esperado do turno não muda.
- **FR-009** Estoque, cozinha e pagamentos não mudam. Contas sem desconto nem cortesia mostram e
  gravam exatamente o que mostravam antes.

## Entidades

- **Cortesia da linha** (`tab_courtesies`): conta, linha do pedido, quantidade, motivo, quem e
  quando deu; quem e quando tirou.
- **Desconto da conta** (colunas em `table_tabs`): tipo (`AMOUNT`/`PERCENT`), valor, motivo. O
  histórico de cada mudança fica em `tab_events`.
- **Restaurante**: `cashier_discount_limit` (0 a 100, padrão 10).
- **Retrato da conta fechada**: `discount` e `courtesy` ao lado de `subtotal`, `service_charge` e
  `total`.

## Critérios de sucesso

- O caixa dá uma cortesia ou um desconto em até 3 toques mais o motivo.
- Nenhuma conta antiga muda de valor depois da migração (contas fechadas ficam com desconto e
  cortesia zero).
- O relatório do turno de um dia com descontos bate com a soma das contas fechadas.

## Premissas (escolhidas sem perguntar; o dono pode rever)

1. Gerente e caixa dão desconto e cortesia; o caixa até 10% da conta por padrão, ajustável pelo
   gerente. Garçom não.
2. O desconto vem antes da taxa de serviço: o serviço é sobre o que o cliente de fato paga de
   consumo.
3. Motivo em texto livre (1 a 140 letras), como o motivo de reabrir conta.
4. O relatório **Vendas** por produto continua com o valor pedido de cada produto; desconto e
   cortesia aparecem nas contas fechadas e no turno.

## Fora do escopo

Desconto por item com porcentagem, cupons e promoções automáticas (happy hour), desconto aprovado
por senha do gerente na tela do caixa, desconto e cortesia na revisão semanal das exceções (019) e
no relatório Vendas, e a nota fiscal (feature própria).

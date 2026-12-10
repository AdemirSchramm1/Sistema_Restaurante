# ADR 0007 — QR code da comanda: código aleatório em texto, como o da mesa

- **Status**: aceito · **Data**: 2026-12-03 · **Feature**: [021](../../../specs/021-comanda-individual/research.md#r3-código-do-qr-code-da-comanda)
- **Contexto**: no modo Comanda (spec 021), cada cliente recebe um cartão impresso com número e QR
  code. O mesmo cartão é lido pelo garçom, pelo tablet da mesa, pelo caixa (câmera ou leitor USB) e
  pelo celular do cliente, que abre o cardápio sem login. O gerente imprime e reimprime os cartões a
  qualquer hora (cartão perdido, folha nova). Não há ativação da comanda pela equipe (decisão do
  dono): quem tem o código pode pedir enquanto a comanda estiver ativa.
- **Decisão**: o QR code é o endereço `/c/{código}`, com um código aleatório de 32 bytes em
  base64url (`deps.tokens.create()`, o mesmo gerador do QR code da mesa), guardado **em texto** em
  `tab_cards.qr_token`, único no banco, e não derivado do número. Uma função `SECURITY DEFINER`
  (`app_tab_card_by_qr_token`) devolve só o restaurante, a comanda e se está ativa; depois tudo roda
  em `withTenantTx` ([ADR 0004](0004-rls-tenant.md)), como em [ADR 0005](0005-cardapio-publico.md).
  **Trocar QR code** gera outro código, grava a hora em `qr_rotated_at` e encerra na mesma transação
  os acessos de celular abertos pelo cartão antigo (`CARD_ROTATED`). O código nunca vai para a
  auditoria (só a hora da troca), para os logs do sistema nem para a resposta de outra tela; um
  teste de integração varre o `audit_log` atrás de qualquer código. Código desconhecido, trocado,
  de outro restaurante ou o número da comanda no lugar do código têm a mesma resposta ("Comanda
  inválida.", no celular 404 com a mesma página), sem dizer se existe.
  **Exceção (2026-12-09, item B6.1 da validação):** com o código certo, a comanda inativa ("Esta
  comanda não está recebendo pedidos. Chame um garçom.") e o restaurante no modo Conta por mesa ("O
  restaurante não usa comandas agora. Chame um garçom.") respondem 200 com o motivo. Quem vê isso já
  tem o cartão ou a foto dele; aprende só que a comanda existe e está inativa, ou o modo do
  restaurante, e o tempo de resposta já mostraria a diferença (cerca de 8 ms contra 5 ms). Em troca,
  o cliente e o garçom sabem o que fazer. Nenhuma das duas respostas diz o número nem abre acesso.
  Aprovado pelo dono em 2026-12-09, contra a alternativa de unificar tudo em "Comanda inválida".
- **Consequências**: **Imprimir** e **Baixar imagem** redesenham o QR code a qualquer hora sem
  invalidar os cartões impressos. Quem lê o banco lê os códigos, como já lê os QR codes das mesas e
  os links dos tablets. A foto de um cartão permite pedir naquela comanda até a troca do código: o
  risco foi aceito pelo dono, e a mitigação é **Trocar QR code** e o fechamento da conta encerrar os
  acessos abertos da comanda. Aprovado pelo dono em 2026-12-03 ("Aprovo, código em texto").
  Como o `/m/{token}` da mesa, o código está no caminho da URL: aparece no log de acesso da
  hospedagem (Vercel) e de proxies no caminho. Quem lê esses logs pode pedir naquela comanda até a
  troca do código, como quem fotografa o cartão, e a mitigação é a mesma.
  Alternativas recusadas: guardar só o hash (SHA-256, como o cookie do acesso), que impede a
  reimpressão (cada folha nova trocaria o código e mataria os cartões já impressos); derivar o código
  de um segredo do servidor (HMAC do id), que invalida todos os cartões quando o segredo gira e é mais
  uma chave para guardar; o número da comanda no endereço, que se adivinha.

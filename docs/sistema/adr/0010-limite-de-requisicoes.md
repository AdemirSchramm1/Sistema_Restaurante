# ADR 0010 — Limite de requisições no PostgreSQL

- **Status**: aceito · **Data**: 2026-12-24 · **Feature**: [028](../../../specs/028-limite-de-requisicoes/plan.md)
- **Contexto**: na validação da 021 (item B6.2), 1.000 leituras do QR code de uma comanda real em 60 s
  abriram 1.000 acessos; com 10 pedidos por acesso, uma comanda fotografada permitia 10 mil pedidos em
  20 minutos. As rotas públicas `/c/{código}`, `/cardapio/comanda/{código}`, `/m/{token}` (que passa
  por `/cardapio/qr/{token}`) e `/t/{token}` não tinham limite nenhum. O login, o esqueci a senha, o
  cadastro e o convite já tinham, desde a 023, com a contagem na tabela `rate_limits`. O dono pediu:
  nada de Redis ou serviço novo sem provar que o PostgreSQL não resolve, e no máximo uma ida a mais ao
  banco por requisição, coberta por índice.

## Opções

| | Vale entre instâncias | Custo por leitura | Serviço novo | Limite por código |
|---|---|---|---|---|
| Memória da instância (o padrão do Better Auth) | não | nenhum | não | sim |
| **PostgreSQL, tabela `rate_limits` (escolhida)** | sim | 1 ida, chave primária | não | sim |
| Redis ou Upstash | sim | 1 ida de rede, até outro provedor | sim (contrato, credencial, outro ponto de falha) | sim |
| Firewall da Vercel (regra de limite) | sim | nenhum no app | não, mas plano pago e configuração fora do código | não: conta por IP e caminho, não pelo dono do código |

A ameaça é uma comanda ou mesa fotografada, que pede de vários IPs: o que segura é o limite **por
código**, que só o app sabe contar. O PostgreSQL já guarda a contagem da 023 e já é ida obrigatória em
toda leitura (a leitura de QR code fazia 7; o tablet, 5).

## Decisão

- Contagem em janela fixa na tabela `rate_limits` da 023, com **uma consulta só** para todas as chaves
  da requisição (`consumeAll` em `src/infra/rate-limit/pg-attempt-limiter.ts`): `insert … on conflict
  do update` por chave primária, em ordem de chave, e a limpeza das linhas vencidas na mesma consulta.
  Sem transação, sem migração nova.
- Chaves da leitura: `cardScan:`, `tableScan:` ou `tabletLink:` com o SHA-256 do código, e
  `scanByIp:<IP>`. Números em `src/domain/ordering/scan-limits.ts`: 10 por comanda, 40 por mesa e 10
  por link de tablet por hora; 240 por IP por minuto (o salão inteiro no Wi-Fi da casa sai com um IP; a
  carga real, que espreme a noite em 4 minutos, faz 116 leituras no primeiro minuto).
- Acima do limite, quem ainda tem o acesso aberto daquele dono continua; os outros recebem 429 com
  `Retry-After` e a mensagem em português. O garçom não tem limite.
- O envio do celular espera outro envio do mesmo acesso (trava consultiva na leitura do acesso que já
  existia): os 10 pedidos por acesso valem com várias instâncias.

## IP e o que acontece fora da Vercel

O IP é o primeiro endereço do `X-Forwarded-For` (`clientIp` em `src/actions/_client-ip.ts`; na rota
`/api/auth`, `advanced.ipAddress` do Better Auth). Na Vercel quem grava esse cabeçalho é a Vercel: ela
sobrescreve o que o cliente mandou, para ninguém forjar o IP
([Vercel, Request headers](https://vercel.com/docs/headers/request-headers)).

- **Outro CDN na frente da Vercel** (Cloudflare com proxy ligado): o IP é o do CDN e todos dividem a
  contagem. O roteiro do deploy proíbe ([08-deploy.md](../08-deploy.md), seção 8).
- **Servidor próprio atrás de nginx ou parecido**: o proxy tem de sobrescrever o cabeçalho
  (`proxy_set_header X-Forwarded-For $remote_addr;`). Um proxy que só acrescenta
  (`$proxy_add_x_forwarded_for`) deixa o cliente escolher o primeiro endereço.
- **Sem proxy nenhum**: o cliente manda o IP que quiser. Os limites por IP não valem nada; os limites
  por e-mail (login, esqueci a senha) e por código (comanda, mesa, tablet) continuam valendo.
- **Sem o cabeçalho**: as leituras contam só no código (um balde "desconhecido" único barraria o
  salão); o login da 023 continua dividindo o balde `desconhecido`, que é o lado seguro para senha.

## Consequências

- Uma leitura dentro do limite custa 1 ida a mais ao banco (testes contam: comanda e mesa 7 → 8,
  tablet 5 → 6; o envio do pedido continua com 22). Medido com o banco a 5 ms: ver
  [04-desempenho.md](../04-desempenho.md#resultado-da-028-limite-de-requisições).
- A carga real nos dois modos de conta, com todos os aparelhos e a equipe saindo do mesmo IP e
  relendo o QR code no meio do turno, não tem leitura recusada (job `carga` da CI).
- Quem fotografa uma comanda pode gastar as 10 leituras da hora; o dono do cartão sem acesso aberto
  ouve "Muitas leituras…", o garçom lança o pedido e o gerente troca o QR code (contagem nova).
- Se aparecer ataque com muitos IPs contra muitas mesas, o próximo passo é a regra de limite do
  firewall da Vercel na frente, não um serviço novo no app.

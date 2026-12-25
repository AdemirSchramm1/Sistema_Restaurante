# Feature 028 — Limite de requisições

**Branch**: `claude/project-thread-ft9ega` · **Criada**: 2026-12-24 · **Status**: implementada, aguardando revisão

**Pedido** (Ademir, 2026-12-24): limite de requisições no login e nas rotas públicas do cardápio.
Na validação da 021 (item B6.2, `docs/validacao/2026-12-06-021-comanda-main-3eec604.md`), 1.000
leituras de uma comanda real em 60 s criaram 1.000 acessos abertos; com 10 pedidos por acesso, uma
comanda fotografada permitia até 10 mil pedidos em 20 minutos. Regras do pedido: Postgres antes de
Redis ou serviço novo; no máximo 1 ida ao banco a mais por requisição, coberta por índice, medida
antes e depois; teste com várias instâncias e teste de carga mostrando que o salão cheio não é
barrado; ADR nova e os capítulos 02 e 10 do manual.

## O que já existia (spec 023, PR #77)

Entrar, esqueci a senha, redefinir senha, criar conta e aceitar convite já tinham limite com a
contagem no PostgreSQL (`rate_limits`), valendo entre instâncias. O `rateLimit` do Better Auth na
rota `/api/auth/*` já grava na mesma tabela (`customStorage`), não na memória. As telas chamam
`auth.api.*` em Server Actions, que não passam pelo limitador do Better Auth; por isso o freio das
telas fica em `src/application/access/attempt-guard.ts`. Esta feature não muda esses números: acrescenta
o teste com duas instâncias de verdade (dois pools, dois `betterAuth`) e documenta o IP.

Os 10 pedidos por acesso do celular também já existiam (spec 009). A validação deles com duas
instâncias mostrou que envios em paralelo do mesmo acesso passavam do limite (contagem e gravação sem
trava); a correção entra aqui (US3).

## Histórias

### US1 — Comanda ou mesa fotografada não vira fábrica de pedidos (P1)

1. Cada comanda aceita no máximo 10 leituras novas do QR code por hora; cada mesa, 40 (QR code da
   mesa); cada link de tablet, 10. A contagem é pelo código impresso: "Trocar QR code" começa uma
   contagem nova, e é o remédio da comanda fotografada.
2. Cada IP faz no máximo 240 leituras por minuto, somando mesa, comanda e tablet.
3. Leitura recusada não abre acesso nem encerra o acesso anterior do celular.
4. A contagem vale para todas as instâncias da Vercel e sobrevive a reinício.

### US2 — O cliente de verdade não fica travado (P1)

1. Com o limite estourado, o celular que ainda tem um acesso aberto daquela comanda ou mesa vai para
   o cardápio com o acesso que já tinha. O tablet já ligado àquela mesa também.
2. Quem não tem acesso aberto vê: "Muitas leituras deste QR code agora. Escaneie de novo em N
   minutos ou chame um garçom." (N arredondado para cima, mínimo 1). O tablet vê: "Muitas tentativas
   de ligar este tablet. Tente de novo em N minutos ou peça ao gerente um link novo." Resposta 429 com
   `Retry-After`.
3. O garçom continua lançando pedidos para a mesa ou comanda, sem limite.
4. O salão cheio de sábado à noite, todo no Wi-Fi do restaurante (um IP só), não é barrado (teste de
   carga, SC-002).

### US3 — Os 10 pedidos por acesso valem com várias instâncias (P1)

1. Envios em paralelo do mesmo acesso, por instâncias diferentes, gravam no máximo 10 pedidos.
2. O mesmo envio repetido (mesmo id do pedido) continua devolvendo o mesmo pedido e não conta.

### US4 — Login, esqueci a senha, cadastro e convite com várias instâncias (P2)

1. As 10 senhas erradas de um e-mail somam entre duas instâncias; a 11ª é recusada na outra.
2. O mesmo para aceitar convite (20 por IP em 10 minutos) e para `/api/auth/*`.

## Requisitos

- **FR-001** Limites das leituras (janela fixa, contagem no PostgreSQL, hora do app):

  | Leitura | Chave | Máximo | Janela |
  |---|---|---|---|
  | QR code da comanda (`/c/{código}` → `/cardapio/comanda/{código}`) | código | 10 | 1 h |
  | QR code da mesa (`/m/{token}` → `/cardapio/qr/{token}`) | token | 40 | 1 h |
  | Link do tablet (`/t/{token}`) | token | 10 | 1 h |
  | Qualquer uma das três | IP | 240 | 1 min |

  Os números ficam em `src/domain/ordering/scan-limits.ts` (um lugar só para mudar).
- **FR-002** A chave guarda o SHA-256 do código, nunca o código (a tabela é global, sem RLS).
- **FR-003** IP: o primeiro endereço do `X-Forwarded-For`, que a Vercel sobrescreve com o IP do
  cliente. Sem IP (fora da Vercel, sem proxy que grave o cabeçalho), vale só o limite do código: um
  balde único "desconhecido" barraria o salão inteiro. Fora da Vercel o cabeçalho pode ser forjado e o
  limite por IP não vale nada; o do código continua valendo (ADR 0010).
- **FR-004** As duas chaves (código e IP) contam numa única consulta, que também apaga as linhas
  vencidas há mais de 1 dia. É a única ida a mais ao banco por leitura, por chave primária.
- **FR-005** O envio do celular trava a linha do acesso antes de contar os pedidos dele (sem ida a
  mais: a trava vai na leitura do acesso que já existia).
- **FR-006** O limitador do login (spec 023) passa a usar a mesma consulta única (antes, a primeira
  tentativa de cada janela fazia uma segunda ida para a limpeza).

## Sucesso

- **SC-001** Leitura dentro do limite: no máximo 1 ida ao banco a mais que antes (teste que conta as
  idas) e a mediana com o banco a 5 ms sobe no máximo ~5 ms (medido antes e depois).
- **SC-002** Carga real nos dois modos de conta, com todos os celulares saindo do mesmo IP: nenhuma
  leitura recusada.
- **SC-003** Duas instâncias lendo a mesma comanda em paralelo abrem no máximo 10 acessos; uma
  comanda fotografada passa de até 10 mil pedidos em 20 minutos para no máximo 100 por hora.

## Fora do escopo

- Redis, Upstash ou firewall da Vercel: o PostgreSQL resolve com uma consulta por chave primária
  (medido; ADR 0010).
- Limite de pedidos por comanda ou por mesa somando os acessos: o teto de leituras × 10 pedidos já
  limita, e o garçom não tem limite.
- Captcha.

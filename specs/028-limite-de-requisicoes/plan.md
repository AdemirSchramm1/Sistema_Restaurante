# Plano: 028 — Limite de requisições

## Desenho

```text
/c/{código} ─307─► /cardapio/comanda/{código} ─┐
/m/{token}  ─307─► /cardapio/qr/{token} ───────┼─► src/actions/_qr-scan.ts, _tablet.ts (429 + Retry-After)
/t/{token} ────────────────────────────────────┘        │ IP: src/actions/_client-ip.ts (X-Forwarded-For)
                                                         ▼
                 src/application/ordering/menu-access.ts: openCardAccess, openMenuAccess, bindTablet
                   1º countScan ──► deps.attempts.consumeAll([código, IP])  ← 1 ida, chave primária
                   recusado: keepOpenAccess (o celular com acesso aberto desta mesa/comanda entra)
                                                         ▼
                 src/infra/rate-limit/pg-attempt-limiter.ts ──► tabela rate_limits (spec 023)
```

- **Domínio** (`src/domain/ordering/scan-limits.ts`): `SCAN_LIMITS` (FR-001) e `scanLimitEntries`
  (chave do código pelo hash e do IP; sem IP, só o código). `verdictOf` (várias chaves → um
  resultado) fica em `src/domain/access/attempt-limits.ts`, ao lado das regras da 023.
- **Porta**: `AttemptLimiter.consumeAll(entries)`; `consume` vira `consumeAll` de uma chave.
- **Infra**: uma consulta com três partes (`unnest` das chaves e janelas; `delete` das linhas vencidas
  há mais de 1 dia que não são destas chaves; `insert … on conflict do update` em ordem de chave).
  A ordem evita que duas instâncias com as mesmas chaves se travem; tirar as chaves da limpeza evita
  apagar e atualizar a mesma linha na mesma consulta.
- **Aplicação**: a contagem vem antes de procurar o código, então código inventado também conta no
  IP. Recusa: `SCAN_LIMIT` com `retryAfterSeconds` (celular) ou `{ kind: "LIMITED" }` (tablet).
  Recusada, a leitura procura o código e o cookie (só no caminho recusado, que pode ser mais lento) e
  mantém o acesso aberto do mesmo dono; não abre nem encerra nada.
- **Envio do pedido** (US3): `loadAccess(..., { lockOrders: true })` põe
  `pg_advisory_xact_lock(hashtextextended('menu_access_orders:' || id, 0))` na leitura do acesso que já
  existia. A consulta seguinte (`countForAccess`) tem foto nova do banco (READ COMMITTED) e vê o
  pedido do envio que esperou. Trava consultiva, não `FOR UPDATE`: fechar a conta e trocar o modo
  atualizam `menu_accesses` com a conta travada, e o envio trava a conta depois do acesso; com
  `FOR UPDATE` os dois poderiam se travar em ciclo.
- **Mensagens** (`error-messages.ts`): `SCAN_LIMIT` e `TABLET_LINK_LIMIT` com os minutos (o mesmo
  arredondamento da 023).

## Por que PostgreSQL (e não Redis, Upstash ou o firewall da Vercel)

O limite precisa valer entre instâncias, e a tabela `rate_limits` da 023 já faz isso. Uma leitura de
QR code já faz 7 idas ao banco (5 no tablet); o limite acrescenta 1, por chave primária, sem
transação. Medido com o banco a 5 ms de ida e volta, o custo é o de uma ida (ver `research.md`). Um
serviço novo custaria uma ida de rede do mesmo tamanho, mais um contrato, uma credencial e um ponto de
falha. Fica a Vercel como segunda camada, se aparecer ataque com muitos IPs (ADR 0010).

## Migração

Nenhuma. A tabela, o índice de `window_started_at` e as permissões são da 0022.

## Custo (SC-001)

| Rota | Idas antes | Idas depois |
|---|---|---|
| QR code da comanda | 7 | 8 |
| QR code da mesa | 7 | 8 |
| Link do tablet | 5 | 6 |
| Envio do pedido pelo celular | 22 | 22 |
| Login, esqueci a senha (1ª tentativa da janela) | 2 por chave | 1 por chave |

`tests/integration/ordering/menu-access-limits.test.ts` conta as idas; `attempt-limiter.test.ts` conta 1 ida
por contagem, também a primeira da janela.

## Complexity Tracking

Nenhuma violação da constituição. Nada de serviço novo (Princípio VII).

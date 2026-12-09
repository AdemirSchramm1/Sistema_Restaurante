# Feature 023 — Proteção do login contra força bruta

**Branch**: `claude/project-thread-il1ims` · **Criada**: 2026-12-09 · **Status**: implementada, aguardando revisão

**Pedido** (Ademir, 2026-12-08): verificar se o login resiste a força bruta de senha. Depois do
relatório da validação (`/mnt/project-files/validacao-login-forca-bruta/relatorio.md`), "pode
implementar tudo" (2026-12-09): a proposta de configuração e os ajustes dos achados.

## Contexto

A validação, com `pnpm build && pnpm start`, mostrou que:

1. As telas públicas (entrar, esqueci a senha, criar conta, aceitar convite e redefinir senha) não
   têm limite nenhum. As ações de servidor chamam `auth.api.*` do Better Auth, e o limitador dele só
   roda nas requisições HTTP de `/api/auth/*`. Uma máquina testou 56 senhas por segundo.
2. "Esqueci a senha" pela tela mandou 100 e-mails para a mesma pessoa em 2 s.
3. Na rota `/api/auth/*`, o limite fica na memória de cada instância e vale só por IP.
4. Com o envio real, "esqueci a senha" demora ~250 ms para e-mail com conta e ~9 ms sem conta.
5. Redefinir a senha não encerra as sessões abertas.
6. Se a primeira requisição de uma instância é `/api/auth/*`, toda senha errada vira erro 500
   (`instanceof APIError` falha entre cópias do módulo).
7. `/api/auth/sign-up/email` cria contas sem restaurante.

## Histórias

### US1 — Ninguém testa senhas sem parar (P1)

1. Depois de 10 senhas erradas para o mesmo e-mail em 15 minutos, o login desse e-mail espera o fim
   da janela, mesmo vindo de muitos IPs. A mensagem diz quanto falta, em minutos.
2. Depois de 10 senhas erradas do mesmo IP em 5 minutos, esse IP espera o fim da janela.
3. Login certo não conta: a equipe toda pode entrar pelo mesmo Wi-Fi do restaurante na troca de
   turno. Login certo zera a contagem do e-mail.
4. Enquanto espera, a mensagem é a mesma para e-mail com e sem conta.
5. O limite vale para todas as instâncias (contagem no PostgreSQL) e não zera quando uma instância
   reinicia.

### US2 — "Esqueci a senha" não vira arma (P1)

1. No máximo 3 e-mails de redefinição por hora para o mesmo endereço, venha o pedido de onde vier.
   Acima disso a tela responde igual ("Se o e-mail estiver cadastrado…"), sem mandar nada.
2. No máximo 5 pedidos por hora do mesmo IP; acima disso a tela diz para esperar.
3. O tempo de resposta não revela se o e-mail tem conta: o envio sai depois da resposta.
4. Redefinir a senha (com o token do e-mail) aceita no máximo 10 tentativas por IP em 10 minutos.
5. Redefinir a senha encerra todas as sessões abertas da pessoa.

### US3 — Cadastro e convite com freio (P2)

1. No máximo 5 cadastros de restaurante por IP em 1 hora. Erro de digitação (nome curto, senha
   fraca) não conta; e-mail já cadastrado conta.
2. No máximo 20 tentativas de aceitar convite por IP em 10 minutos.

### US4 — A rota HTTP do Better Auth fica fechada e limitada (P2)

1. Os caminhos que o app não usa por HTTP (`/sign-up/email`, `/sign-in/email`,
   `/request-password-reset`, `/reset-password`) respondem 404. O app usa esses fluxos só pelas telas.
2. O que sobra (o link do e-mail `/reset-password/<token>`, sessão) tem limite por IP com contagem no
   PostgreSQL.

### US5 — Senha errada nunca vira erro 500 (P1)

1. Senha errada mostra "E-mail ou senha incorretos." mesmo quando a instância começou por
   `/api/auth/*`. O mesmo vale para link de redefinição inválido e e-mail já cadastrado.

## Requisitos

- **FR-001** Limites (janela fixa, contagem no PostgreSQL, mesma hora para todas as instâncias):

  | Ação | Chave | Máximo | Janela | Conta |
  |---|---|---|---|---|
  | Entrar | e-mail | 10 | 15 min | só senha errada |
  | Entrar | IP | 10 | 5 min | só senha errada |
  | Esqueci a senha | destinatário | 3 | 1 h | todo pedido (sem avisar) |
  | Esqueci a senha | IP | 5 | 1 h | todo pedido |
  | Redefinir senha | IP | 10 | 10 min | toda tentativa |
  | Criar conta | IP | 5 | 1 h | menos erro de digitação |
  | Aceitar convite | IP | 20 | 10 min | toda tentativa |
  | `/api/auth/*` | IP + caminho | 20 (link de redefinição) / 60 (resto) | 10 min / 1 min | toda requisição |

- **FR-002** Mensagem de espera: "Muitas tentativas. Tente de novo em N minutos." (N arredondado para
  cima, mínimo 1). Mesma mensagem com e sem conta.
- **FR-003** E-mail normalizado (minúsculas, sem espaços) na chave; IP do `X-Forwarded-For` (a Vercel
  sobrescreve esse cabeçalho). Sem IP, todos dividem a chave `desconhecido`.
- **FR-004** `revokeSessionsOnPasswordReset` ligado.
- **FR-005** E-mail de redefinição enviado depois da resposta (`after()` do Next.js).
- **FR-006** Erros do Better Auth reconhecidos por `isAPIError` (nome do erro), não por `instanceof`.
- **FR-007** Linhas vencidas da tabela de limites são apagadas sozinhas.

## Fora do escopo

- Captcha. Fica para quando aparecer abuso real.
- Bloqueio permanente de conta. A espera acaba com a janela, para ninguém travar a conta de outra
  pessoa por tempo indeterminado.
- Confirmação de e-mail no cadastro (ADR 0008, proposta separada).

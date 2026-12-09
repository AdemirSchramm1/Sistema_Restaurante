# Feature 025 — Confirmar o e-mail do dono no cadastro

**Branch**: `claude/project-thread-vnxgi1` · **Criada**: 2026-12-09 · **Status**: em implementação

**Pedido** (Ademir, 2026-12-08): decidir se o cadastro pode continuar sem confirmar o e-mail. A
análise virou o [ADR 0008](../../docs/sistema/adr/0008-confirmacao-de-email.md), com três opções.
Ademir escolheu a opção (b) em 2026-12-09 ("pode ir fazendo a opção B") e pediu um limite para ninguém
abusar do envio de e-mails: "podes colocar um limite de 5 resends por mês".

Número 025: a 023 (limite de tentativas no login, já na `main`) e a 024 (desconto e cortesia) são de
outros ramos.

## Contexto

Hoje `/criar-conta` cria o login, o restaurante e o gerente e já entra, sem provar que a pessoa
recebe e-mail naquele endereço. Se o dono digita o próprio e-mail errado, um dia perde o acesso, e se
o endereço errado é de outra pessoa, ela vira gerente pelo "Esqueci a senha". Os membros da equipe já
provam o e-mail ao aceitar o convite, porque o link só chega na caixa deles.

## Histórias

### US1 — O dono confirma o e-mail antes de entrar (P1)

1. Ao criar a conta, o sistema cria o restaurante e o gerente, **não entra** e mostra "Confira seu
   e-mail" com o endereço digitado e o botão **Reenviar e-mail**.
2. O e-mail "Confirme seu e-mail" traz um link que vale 24 horas. Ao abrir o link, o e-mail fica
   confirmado, a pessoa entra e cai na primeira tela do gerente.
3. Link vencido ou inválido mostra "Link inválido ou vencido." e o caminho para pedir outro (entrar
   com e-mail e senha manda um novo).
4. Link de um e-mail já confirmado não entra sozinho: mostra "E-mail confirmado. Entre com seu e-mail
   e senha."
5. Quem tenta entrar sem ter confirmado, com a senha certa, vê "Confirme seu e-mail antes de entrar.
   Enviamos um novo link para a sua caixa de entrada." e o sistema reenvia o link (dentro do limite).
   Senha errada continua com "E-mail ou senha incorretos." (sem dizer se o e-mail existe).
6. "E-mail já cadastrado" continua aparecendo no cadastro, como hoje.

### US2 — A equipe não sente diferença (P1)

1. Aceitar o convite confirma o e-mail na hora: o membro entra direto, sem segundo e-mail.
2. Redefinir a senha pelo link do e-mail também confirma o e-mail (o link prova a caixa).
3. Quem já existe no banco antes desta feature fica confirmado (a migração marca todos).

### US3 — Limite de e-mails de confirmação (P1)

1. No máximo **5 e-mails de confirmação por endereço a cada 30 dias**, contando o do cadastro, os do
   botão **Reenviar e-mail** e os da tentativa de entrar sem confirmar.
2. Passou do limite, o sistema não manda e o botão mostra "Limite de 5 e-mails de confirmação em 30
   dias atingido para este endereço. Tente de novo depois ou fale com o suporte."
3. Dois pedidos ao mesmo tempo não passam do limite (o banco conta e grava numa trava só).
4. A contagem é por endereço e só de inserção: nada é apagado nem editado.

## Fora do escopo

- Limite de tentativas por IP no cadastro, no login e no "Esqueci a senha": spec 023. Este limite por
  endereço não impede alguém de cadastrar muitos endereços diferentes; quem segura isso é o limite de 5
  cadastros por IP por hora da 023 (cada e-mail de confirmação novo precisa de um cadastro). Revogar
  sessões ao redefinir a senha também é da 023.
- Trocar o e-mail da conta, limpeza de restaurantes nunca confirmados.
- Domínio do Resend, SPF, DKIM e DMARC: configuração de produção (ADR 0008).

## Critérios de aceite

- Cadastro não cria sessão; login de e-mail não confirmado é recusado; o link confirma e entra.
- Convite aceito e senha redefinida deixam `email_verified` verdadeiro.
- O 6º e-mail de confirmação do mesmo endereço em 30 dias não sai, nem com pedidos simultâneos.
- Fluxo ponta a ponta: criar conta → ler o link no e-mail → entrar no estoque.

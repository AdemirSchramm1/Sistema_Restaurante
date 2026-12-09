# ADR 0008 — Confirmação do e-mail do dono no cadastro

- **Status**: aceito · **Data**: 2026-12-09 · **Feature**: [025](../../../specs/025-confirmar-email-do-dono/plan.md)
- **Contexto**: até a 025, `/criar-conta` criava o gerente e já entrava, sem provar que a pessoa
  recebe e-mail naquele endereço. O e-mail dos membros já era provado pelo convite (o link só chega na
  caixa deles); o do dono, nunca. Riscos: dono com o e-mail digitado errado perde o acesso para sempre
  (nenhum outro gerente troca o e-mail ou a senha dele) e, se o endereço errado é de outra pessoa,
  ela vira gerente pelo "Esqueci a senha"; alguém cria conta com o e-mail de outra pessoa e bloqueia o
  endereço dela. Análise completa e as três opções (deixar como está; confirmar só o dono; confirmar
  todos) no pedido de 2026-12-08.
- **Decisão**: opção (b), aprovada pelo dono do projeto em 2026-12-09. `requireEmailVerification` do
  Better Auth ligado para todos; o convidado nasce confirmado no aceite do convite e quem redefine a
  senha pelo link também fica confirmado. O cadastro não entra: manda o link (24 horas, entra sozinho
  ao confirmar). Limite de **5 e-mails de confirmação por endereço a cada 30 dias**, contando cadastro,
  Reenviar e tentativa de entrar sem confirmar, numa tabela só de inserção (`email_sends`) com trava
  por endereço (pedido do dono: "limite de 5 resends por mês").
- **Consequências**: o dono confirma uma vez; a equipe não sente diferença; redefinir a senha passa a
  ser seguro para todos. O cadastro passa a depender do envio de e-mail (falha no envio não desfaz o
  cadastro: a tela oferece Reenviar). O limite por endereço não segura quem cadastra muitos endereços
  diferentes: isso é o limite por IP (spec 023). Convite para endereço digitado errado não muda: a
  defesa continua sendo a tela Equipe, cancelar convite, desativar membro e a auditoria.
  Alternativas recusadas: (a) deixar como está, pelo risco do dono com e-mail errado; (c) confirmar
  todos com um segundo e-mail ao convidado, que repete a prova que o convite já faz.
- **Produção** (antes de ligar `MAILER=resend`): domínio próprio verificado no Resend, de preferência
  um subdomínio só de envio, com os registros SPF e DKIM que o painel gera (o domínio de teste
  `resend.dev` só entrega para o dono da conta Resend); DMARC recomendado, começando em `p=none`;
  `MAIL_FROM` nesse domínio e `BETTER_AUTH_URL` com o endereço público (monta o link). Plano grátis do
  Resend: 3.000 e-mails por mês e 100 por dia somando todos os restaurantes (dezembro de 2026); o Pro
  (US$ 20 por mês, 50.000, sem limite diário) quando houver clientes. A migração 0024 marca como
  confirmados todos os usuários que já existem e vai antes do código novo.

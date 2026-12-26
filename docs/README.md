# Documentação — OrderMenu

A documentação tem duas partes:

| Parte | Pergunta que responde | Quem lê |
|---|---|---|
| [`produto/`](produto/) | **O que** o sistema faz e **por quê**: regras de negócio, fluxos, critérios de aceite | Dono do produto, quem escreve specs, quem testa |
| [`sistema/`](sistema/) | **Como** o código funciona: arquitetura, modelo de dados, TDD, convenções | Quem desenvolve |

E se liga ao fluxo **Spec Kit**:

- `.specify/memory/constitution.md` — princípios inegociáveis do projeto (TDD, livro imutável…).
- `specs/NNN-nome/` — uma pasta por feature (spec → plan → tasks), criada com `speckit specify`.
  Cada spec **referencia** os documentos de `produto/` em vez de copiá-los.
  O status de cada spec fica na linha do topo; "implementada (aguardando aceite do dono)" tem a
  lista "Aceite do dono" logo abaixo. O [roadmap](produto/roadmap.md) lista
  todas as features e diz por que não existem as pastas 005 e 017.

## Índice

### Produto

- [Roadmap do produto (todas as features, por módulo)](produto/roadmap.md)
- Módulo de Estoque
  - [00 — Visão geral e roadmap](produto/estoque/00-visao-geral.md)
  - [01 — Grupos de itens](produto/estoque/01-grupos-de-itens.md)
  - [02 — Cadastro de itens](produto/estoque/02-cadastro-de-itens.md)
  - [03 — Fornecedores](produto/estoque/03-fornecedores.md)
  - [04 — Produtos (fichas técnicas)](produto/estoque/04-fichas-tecnicas.md)
  - [06 — Movimentações](produto/estoque/06-movimentacoes.md)
  - [08 — Ciclo operacional](produto/estoque/08-ciclo-operacional.md)
  - [09 — Controles e permissões](produto/estoque/09-controles-e-permissoes.md)
  - [10 — Indicadores](produto/estoque/10-indicadores.md)
  - [13 — Decisões adotadas](produto/estoque/13-decisoes-adotadas.md)
  - [Fonte: manual de estoque (outubro de 2026, conversão do original)](produto/estoque/fontes/manual-estoque-2026-10.md)
- Módulo de Pedidos
  - [00 — Visão geral](produto/pedidos/00-visao-geral.md)
  - [01 — Mesas e QR codes](produto/pedidos/01-mesas-e-qr-code.md)
  - [02 — Cardápio do cliente](produto/pedidos/02-cardapio-do-cliente.md)
  - [03 — Cozinha e garçom](produto/pedidos/03-cozinha-e-garcom.md)
  - [04 — Adicionar e tirar](produto/pedidos/04-adicionar-e-tirar.md)
  - [05 — Conta da mesa e caixa](produto/pedidos/05-conta-da-mesa.md)
  - [06 — Editar o cardápio](produto/pedidos/06-editar-o-cardapio.md)
  - [07 — Caixa do dia](produto/pedidos/07-caixa-do-dia.md)
  - [08 — Lançar pedido (garçom)](produto/pedidos/08-lancar-pedido.md)
  - [09 — Tablet da mesa](produto/pedidos/09-tablet-da-mesa.md)
  - [10 — Comandas](produto/pedidos/10-comandas.md)

### Sistema

- [00 — Visão geral da arquitetura](sistema/00-arquitetura.md)
- [01 — Desenvolvimento guiado por testes (TDD)](sistema/01-tdd.md)
- [02 — Convenções de código](sistema/02-convencoes.md)
- [03 — Padrões do front (cores, fontes, componentes)](sistema/03-padroes-do-front.md)
- [04 — Desempenho (regras e como medir)](sistema/04-desempenho.md)
- [05 — Testes de tela (tamanhos, imagens de referência, axe)](sistema/05-testes-de-tela.md)
- [06 — CI/CD e pull requests (um PR por feature, CI em jobs paralelos)](sistema/06-ci-cd.md)
- [07 — Operação: backup, restauração e simulado (Neon)](sistema/07-operacao.md)
- [08 — Deploy na Vercel com Neon (roteiro e lista de pronto para abrir)](sistema/08-deploy.md)
- [09 — Monitoramento de erros (Sentry e aviso por e-mail)](sistema/09-monitoramento-de-erros.md)
- [Glossário PT → código](sistema/glossario.md)
- [Validações (relatórios, commit validado e como repetir)](validacao/README.md)
- ADRs (decisões de arquitetura)
  - [0001 — ORM: Drizzle](sistema/adr/0001-orm-drizzle.md)
  - [0002 — Provedor PostgreSQL: Neon](sistema/adr/0002-postgres-neon.md)
  - [0003 — Autenticação: Better Auth, papéis no domínio](sistema/adr/0003-auth-better-auth.md)
  - [0004 — Isolamento de restaurantes com RLS](sistema/adr/0004-rls-tenant.md)
  - [0005 — Cardápio público: QR code da mesa e acesso de 20 minutos](sistema/adr/0005-cardapio-publico.md)
  - [0006 — Fotos do cardápio: loja de arquivos atrás de uma porta](sistema/adr/0006-fotos-do-cardapio.md)
  - [0007 — QR code da comanda: código aleatório em texto](sistema/adr/0007-qr-code-da-comanda.md)
  - [0008 — Confirmação do e-mail do dono no cadastro](sistema/adr/0008-confirmacao-de-email.md)
  - [0009 — Monitoramento de erros com aviso por e-mail](sistema/adr/0009-monitoramento-de-erros.md)
  - [0010 — Limite de requisições no PostgreSQL](sistema/adr/0010-limite-de-requisicoes.md)
- Módulo de Estoque
  - [01 — Modelo de dados](sistema/estoque/01-modelo-de-dados.md)
  - [02 — Regras de cálculo (domínio)](sistema/estoque/02-regras-de-calculo.md)
  - [03 — Movimentações e saldo](sistema/estoque/03-movimentacoes-e-saldo.md)
  - [04 — Plano de testes](sistema/estoque/04-plano-de-testes.md)
- Módulo de Pedidos
  - [01 — Modelo de dados](sistema/pedidos/01-modelo-de-dados.md)
  - [02 — Regras (domínio)](sistema/pedidos/02-regras.md)
  - [03 — Rota pública e acesso ao cardápio](sistema/pedidos/03-rota-publica.md)
  - [04 — Plano de testes](sistema/pedidos/04-plano-de-testes.md)

## Como manter

- Mudou uma regra de negócio? Atualize `produto/` **no mesmo PR**.
- Mudou arquitetura, tabela ou convenção? Atualize `sistema/` **no mesmo PR**.
- Criou um `.md` em `docs/`? Ponha uma linha para ele neste índice (ou no sub-índice da pasta, como
  [`validacao/README.md`](validacao/README.md)). `pnpm docs:check` confere isso no job `estatico`
  da CI, que roda também em PR só de documentação, e falha com o nome do arquivo que faltou.
- Itens marcados *(decisão a confirmar na spec)* ainda não foram decididos; resolva no
  `speckit clarify` da feature e atualize o documento.

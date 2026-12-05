# Feature 022 — Identidade visual OrderMenu

**Branch**: `claude/021-identidade-ordermenu` · **Criada**: 2026-12-02 · **Status**: implementada (PR #47,
2026-12-03)

Nasceu como 021, no mesmo dia da comanda individual, que também saiu 021. Virou 022 em 2026-12-05
(validação da comanda, achado 11); o nome do ramo continua o de antes.

**Pedido** (Gustavo, 2026-12-02): atualizar a identidade visual do sistema seguindo o manual de
marca "OrderMenu — Identidade visual, versão 1, dezembro de 2026" (logo, paleta, tipografia e
interface da plataforma). O PR fica para o Ademir aprovar.

**Decisões tomadas antes de começar** (Gustavo, 2026-12-02):

| Pergunta | Decisão |
|---|---|
| Arquivo da logo | Redesenhar em SVG, igual ao manual (cloche + comanda) |
| Menu das telas da equipe | Continua na lateral, mas claro (branco), com o item ativo em pêssego |
| Modo escuro | Manter, adaptado à paleta nova (café + vermelho) |
| Duas cores do manual não passam o contraste do repositório | Ajustar o mínimo: verde um tom mais escuro onde tem texto branco; borda dos campos em café (a areia fica em cartões e divisórias) |

## Contexto

A spec 012 deu ao sistema a cara de "Sistema Restaurante": chapéu de chef num quadrado de páprica,
Fraunces nos títulos, fundo creme e menu lateral escuro ("lousa"). O produto agora se chama
**OrderMenu** e tem manual de marca. Esta feature troca a cara, sem mudar nenhuma regra de negócio,
tela, fluxo ou texto além do nome do produto.

## Histórias

### US1 — O sistema tem a marca OrderMenu (P1)

1. O nome do produto é "OrderMenu" na aba do navegador, nas telas de entrada, no menu e na página
   "não encontrado".
2. A marca é o cloche (tampa de prato) com a comanda embaixo, em SVG, na cor da marca. O nome usa
   Space Grotesk Bold com "Menu" na cor da marca.
3. Ícone do navegador e do celular (favicon e ícone da tela inicial) com o cloche branco num quadrado
   vermelho de cantos arredondados.
4. O menu lateral mostra a logo OrderMenu e, embaixo, o nome do restaurante.

### US2 — Paleta e fontes do manual (P1)

1. Cor da marca `#D93A1F` em botões principais, links e destaques; `#B02E17` no hover/pressionado e
   no texto vermelho pequeno; pêssego `#FCE3DA` em fundos suaves e item selecionado.
2. Fundo das telas branco; creme `#FFF6EC` em fundos suaves; texto café `#1C1410` (secundário
   `#6B574B`); bordas e divisórias areia `#EADBCB`.
3. Status só dentro da plataforma: novo/informação azul `#2563EB`, em preparo/atenção âmbar
   `#E09B12`, pronto/sucesso verde `#1E8E4E`, erro/cancelado vinho `#9B1C2C`.
4. Títulos em Space Grotesk (Medium, SemiBold, Bold); textos em Inter.
5. Cartões com canto de 16 px; botões e campos com 10 px; etiquetas redondas.
6. Modo escuro continua seguindo o aparelho, com fundo café, texto creme e o vermelho clareado para
   ler bem.

### US3 — Nada piora (P1)

1. Todo par de texto e fundo continua com contraste ≥ 4,5:1, e bordas de campo, foco e barras de
   gráfico ≥ 3:1, nos dois modos.
2. Nenhuma cor crua fora do tema; nenhum teste enfraquecido.
3. Alvos de toque continuam com 44 px onde já tinham.

## Requisitos

- **FR-001** `PRODUCT_NAME` = "OrderMenu", usado no título da aba (`%s · OrderMenu`).
- **FR-002** `BrandMark` desenha o cloche + comanda em SVG com `currentColor` (detalhes vazados por
  máscara, para funcionar sobre qualquer fundo); `BrandLogo` junta o símbolo e o nome.
- **FR-003** Tokens claros iguais às cores do manual (tolerância de arredondamento do OKLCH), com as
  exceções de contraste abaixo.
- **FR-004** Exceções de contraste, registradas em `docs/sistema/03-padroes-do-front.md`:
  - `success` (fundo de botão/selo com texto branco): `#1E8E4E` dá 4,2:1; usa um verde mais escuro.
  - `input` (borda de campo): areia dá 1,4:1; usa café claro com ≥ 3:1.
  - `chart-2` (barra âmbar sobre creme): `#E09B12` dá 2,2:1; usa um âmbar mais escuro.
  - O vermelho da marca como **texto** sobre creme dá 4,3:1; texto vermelho pequeno usa o vermelho
    escuro (`primary-soft-foreground`), como o manual manda.
- **FR-005** Token novo `primary-hover` (`#B02E17`) para hover/pressionado do botão principal.
- **FR-006** `--font-display` = Space Grotesk (`next/font`), no lugar da Fraunces.
- **FR-007** Raios: `rounded-lg` = 10 px (botões, campos, itens do menu) e `rounded-xl` = 16 px
  (cartões, tabelas), pelo tema do Tailwind.
- **FR-008** Menu lateral claro: fundo branco, borda areia, item ativo em pêssego com texto e ícone
  vermelho escuro.
- **FR-009** Favicon (`app/icon.svg`, `app/favicon.ico`) e ícone da tela inicial
  (`app/apple-icon.png`) com o cloche.

## Fora do escopo

- Cardápio do cliente (QR e tablet) com a marca OrderMenu: continua mostrando o nome do
  restaurante; só herda cores e fontes. Colocar "OrderMenu" ali é decisão de produto.
- Mudar layout de telas (o menu no topo do mock do manual não entra).
- Peças de Instagram e apresentação comercial do manual.

## Critérios de sucesso

- **SC-001** `tokens.test.ts` verde com os pares novos e o teste "o tema segue o manual".
- **SC-002** Unidade, lint, tipos e formato verdes; testes de tela com as imagens de referência
  regravadas na imagem oficial do Playwright.
- **SC-003** Nenhuma regra de negócio, rota ou texto de tela muda além do nome do produto.

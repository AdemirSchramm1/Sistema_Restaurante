# Padrões do front

> Criado na spec 012. O contrato de cada componente (props e valores) está em
> [specs/012-nova-cara-e-desempenho/contracts/ui-components.md](../../specs/012-nova-cara-e-desempenho/contracts/ui-components.md);
> aqui ficam as regras de uso.

## Identidade

> Desde a spec 022 o produto se chama **OrderMenu** e segue o manual de marca (versão 1, dezembro de
> 2026). A estrutura (tokens por função, modo escuro, testes de contraste) é a da spec 012.

As cores têm **nome por função**, nunca por cor: quem escreve `bg-primary` não precisa saber que é
o vermelho OrderMenu, e o modo escuro troca tudo junto. Regra do manual: fundo branco, texto café,
**vermelho só no que é ação**; proporção aproximada creme + branco 60%, café 25%, vermelho 15%.

| Função (token) | Cor do manual | Uso |
|---|---|---|
| `primary` | Vermelho OrderMenu `#D93A1F` | ação principal, link, destaque de preço, logo |
| `primary-hover` | Vermelho escuro `#B02E17` | botão principal no hover e pressionado |
| `primary-soft` / `primary-soft-foreground` | Pêssego `#FCE3DA` / vermelho escuro | fundo suave, item selecionado; **texto vermelho pequeno é sempre o vermelho escuro** |
| `background`, `card`, `sidebar` | Branco `#FFFFFF` | fundo das telas, cartões, menu lateral |
| `muted` | Creme `#FFF6EC` | fundo suave, painel das telas de entrada |
| `foreground` / `muted-foreground` | Café `#1C1410` / café médio `#6B574B` | texto e texto secundário (no lugar do preto e do cinza) |
| `border`, `secondary` | Areia `#EADBCB` | bordas, divisórias, linhas de tabela, botão secundário |
| `info` | Azul `#2563EB` | pedido novo, aviso neutro |
| `warning` | Âmbar `#E09B12` (texto café) | em preparo, atenção, estoque baixo, Repor |
| `success` | Verde (ver exceções) | pronto, pago, entregue |
| `destructive` / `danger-soft` | Vinho `#9B1C2C` | erro, apagar, cancelar; vinho para não confundir com a marca, **sempre com ícone ou texto** |
| `sidebar-accent` / `sidebar-primary` | Pêssego / vermelho escuro | item ativo do menu |
| `chart-1` a `chart-4` | Vermelho, âmbar, verde, azul | barras dos gráficos |

Etapas do pedido: Recebido/novo `info`, Em preparo `warning`, Pronto `success`, Entregue neutro,
Cancelado `danger` (quadro da cozinha e `STATUS_TONES`). Na marca sem texto da cozinha (bolinha da
coluna e faixa do cartão), Em preparo usa `warning-strong`, o âmbar mais escuro (ver exceções); o
fundo âmbar com texto café continua `warning`.

As quatro cores de status (azul, âmbar, verde, vinho) são só da plataforma: não vão para
Instagram nem material de venda.

**Exceções de contraste** (a cor do manual não passa no teste; usamos um tom vizinho):

| Token | Manual | Usado | Por quê |
|---|---|---|---|
| `success`, `chart-3` | `#1E8E4E` | `#1B8548` | texto branco sobre o verde do manual dá 4,2:1 (mínimo 4,5) |
| `input` | areia `#EADBCB` | café claro `#9C887C` | borda de campo em areia dá 1,4:1 com o branco (mínimo 3) |
| `chart-2` | `#E09B12` | `#B87A0A` | barra âmbar sobre o creme dá 2,2:1 (mínimo 3) |
| `warning-strong` | `#E09B12` | `#B87A0A` | marca de etapa sem texto (bolinha e faixa "Em preparo" da cozinha) dá 2,4:1 no branco e 2,2:1 no creme (mínimo 3) |

- As cores ficam em OKLCH nas variáveis de `app/globals.css` (o hexadecimal do manual fica no
  comentário), com uma segunda tabela para `prefers-color-scheme: dark`. O modo escuro segue o
  sistema da pessoa; não há botão. Ele não está no manual: é a adaptação da spec 022, com fundo café
  `#1C1410`, cartão `#261C17`, texto creme e o vermelho clareado (`#F0664B`) com texto café nos
  botões.
- `tokens.test.ts` confere que cada token claro é a cor do manual (ou a exceção da tabela acima).
  Mudou o manual? Mude o teste junto.
- Cada função tem a cor cheia (`bg-success`, com `text-success-foreground`) e a suave
  (`bg-success-soft`, com `text-success-soft-foreground`). Selo, aviso e fundo de linha usam a suave;
  botão usa a cheia.
- **Cor crua é proibida** em `app/` e `src/components/`: uma classe da paleta do Tailwind
  (`bg-red-500`, `text-white`, `bg-black/40`…) faz `src/components/ui/no-raw-colors.test.ts` falhar.
  O mesmo teste barra cor escrita direto em `app/` e `src/` (hexadecimal, `rgb()`, `hsl()`,
  `oklch()`, `color-mix()` e valores arbitrários como `bg-[#D93A1F]` ou `fill-[color:…]`). Cor
  escrita direto só existe em `globals.css` (tema e regra de impressão), na cor da barra do
  navegador (`themeColor`, em `app/layout.tsx`), que não aceita variável, na camada preta sobre a
  foto da capa (`src/domain/menu/cover-overlay.ts`, com teste de contraste) e no ícone do navegador
  (`app/icon.svg`). Exceção nova entra na lista do teste, com o motivo.
- **Contraste**: todo par de texto e fundo passa 4,5:1 e toda cor que não é texto (borda de campo,
  anel de foco, barras dos gráficos) passa 3:1, nos dois modos. Quem confere é
  `src/components/ui/tokens.test.ts`, que converte OKLCH para sRGB (`src/lib/contrast.ts`).
- **Texto vermelho**: o vermelho da marca (`text-primary`, também no `hover:`) só é texto no preço em
  destaque e na logo; link, resumo de `<details>` e qualquer texto vermelho pequeno usam o vermelho
  escuro (`text-primary-soft-foreground`, 6,5:1 no branco). Quem confere é
  `src/components/ui/small-red-text.test.ts`, com a lista do que pode.

### Marca

- `BrandMark` é o símbolo (cloche + comanda), em SVG com `currentColor`; detalhes vazados por
  máscara. Principal: `text-primary` (padrão). Negativa: branco sobre o vermelho. Fundo escuro:
  vermelho, com o nome em creme.
- `BrandLogo` é a logo horizontal (símbolo + "Order" + "Menu" em `text-primary`, Space Grotesk
  Bold). `Brand` é a logo com o nome do restaurante embaixo (menu lateral e telas de entrada).
- Regras do manual: respiro de metade da altura do ícone em volta; logo horizontal com no mínimo
  120 px de largura; ícone sozinho com no mínimo 24 px. Não esticar, girar, trocar cor, aplicar
  sombra, contorno ou degradê, nem mudar a fonte do nome.
- Ícones do navegador: `app/icon.svg`, `app/favicon.ico` e `app/apple-icon.png` (cloche branco no
  quadrado vermelho). Mudou o símbolo? Gere os três de novo a partir do `icon.svg`.
- O cardápio do cliente (QR e tablet) mostra o **restaurante**, não a marca OrderMenu.

### Fontes

- **Inter** no texto, com números tabulares (`tabular-nums`) em valores e tabelas.
- **Space Grotesk** (`font-display`) na logo, nos títulos e em números grandes: o `h1` da tela (já
  vem no `PageHeader`), o nome da mesa e os títulos das telas de operação (cozinha, garçom, caixa,
  cardápio do cliente). Pesos 500, 600 e 700.
- As duas vêm do `next/font` (`app/layout.tsx`): baixadas no build e servidas pelo próprio domínio,
  sem chamada ao Google quando a tela abre e sem salto de layout.
- As duas são arquivos variáveis: declare **sem lista de `weight`**, para virar uma só face com a
  faixa de pesos (Space Grotesk `300 700`). Uma face por peso apontando para o mesmo arquivo fazia o
  Chromium às vezes desenhar o título 600 perto de 590, e a imagem de referência do cardápio escuro
  falhava na CI de vez em quando. O teste "a fonte dos títulos é uma só face variável" em
  `tests/screens/smoke.spec.ts` guarda isso.

### Forma

- Cantos pelo tema do Tailwind (`@theme` em `globals.css`): `rounded-lg` = 10 px em botões, campos
  e itens do menu; `rounded-xl` = 16 px em cartões e tabelas; `rounded-full` em selos.
- Espaçamento em múltiplos de 8 px; ícones do Lucide com 24 px no desenho e traço 2 px.

## Componentes

Use o componente do padrão antes de escrever classes. Todos estão em `src/components/ui/` e
`src/components/layout/`, com teste ao lado.

| Para | Use | Observações |
|---|---|---|
| Título da tela, voltar, selos e ações | `PageHeader` | Toda tela da equipe começa com ele. É o único `h1`. |
| Botão, ou link com cara de botão | `Button`, `buttonVariants()` | `size="xl"` (48 px) nas ações principais da cozinha, do caixa e do cardápio do cliente. `destructive` só para apagar ou cancelar. |
| Formulário curto (campos escondidos + um botão) | `ActionForm` | Inativar, bloquear, esgotado hoje, revogar convite. Mostra o erro do servidor e aceita `size` e `variant`. |
| Passo da operação (Começar preparo, Pronto, Entregue) | `useOptimisticSteps`, `StepForm`, `StepError` (`src/components/ordering/optimistic-step.tsx`) | O pedido muda na tela no toque e volta com o aviso se o servidor recusar (spec 020). Motivo em `04-desempenho.md` (regra 11). |
| Tela que se atualiza sozinha | `AutoRefresh` com `stamp` | Pergunta o carimbo antes de buscar a tela (regra 12); sem rede, avisa e não troca a tela pela página de erro do navegador. |
| Link no meio do texto ou da tabela | `TextLink` | Nunca `<a>` ou `<Link>` com classes próprias. |
| Qualquer link interno | `Link` de `@/components/ui/link` | O `next/link` sem pré-carga e que, sem internet, não troca de tela e avisa; o lint recusa importar `next/link` direto. Motivo em `04-desempenho.md` (regra 10). |
| Componente que só um modo ou um toque mostra | `onDemand` (`src/components/ui/on-demand.ts`) | Baixa só quando a tela o mostra: `preload()` antes do toque e `startTransition` ao abrir. Nunca `next/dynamic`. Motivo em `04-desempenho.md` (regra 13). |
| Mensagem de erro num componente de cliente | As da área, em `src/components/forms/messages/`, ou a mensagem pronta do servidor | O catálogo inteiro (`messageFor`) fica no servidor (regra 13). |
| Aviso do casco que some numa tela | `HiddenOn` (`src/components/layout/hidden-on.tsx`) | O aviso vem desenhado do servidor; o navegador só o esconde na tela indicada. |
| Situação curta (inativo, esgotado, atrasado) | `Badge` com `tone` | `neutral`, `primary`, `success`, `warning`, `danger`, `info`. |
| Mensagem que pede atenção | `Alert` com `tone` | `error` vira `role="alert"`; `success` vira `role="status"`. |
| Bloco de conteúdo | `Card`, `CardTitle` | `CardTitle` é `h2`; use `as="h3"` dentro de outro cartão. |
| Lista vazia | `EmptyState` | Diz o que fazer, não só "nada aqui". |
| Campos | `Input`, `Select`, `Textarea`, `Label`, `Checkbox` | 40 px de altura; `aria-invalid` pinta a borda de beterraba. |
| Tabela | `Table`, `Th`, `Td` | `Td numeric` para valores (direita e números tabulares). |
| Barras de gráfico | `BarList` | `color` de 1 a 4 escolhe a cor do gráfico. |
| Marca | `Brand`, `BrandLogo`, `BrandMark` | Menu lateral, telas de entrada e "não encontrado" (ver "Marca" acima). |
| Campo de 44 px | `Input`, `Select`, `Textarea` com `size="lg"` | Cardápio do cliente e tela Cardápio, onde todo alvo de toque tem 44 px. |
| Foto do produto | `ProductPhoto` (`src/components/ordering/product-photo.tsx`) | Sempre 4:3, `srcset` das larguras guardadas, `sizes` da largura real do cartão, `lazy` fora das duas primeiras. Sem foto, não desenha nada. |
| Cartão do produto | `ProductCard` | Foto e nome abrem a tela do prato; descrição em 3 linhas (`data-clamp`); botão "Adicionar". |
| Barra de seções | `SectionBar` | Presa no topo; com muitas seções rola para o lado só dentro dela. Marca a seção na tela com `aria-current`. |
| Moldura de pré-visualização | `PreviewFrame` | "Ver como o cliente": Celular, Tablet em pé e Tablet deitado. |

### Casco da tela

- `AppShell` monta o menu lateral claro (a partir de 1024 px), com a logo OrderMenu e o restaurante
  embaixo, e, no celular, a barra do topo com o botão "Menu". O item ativo fica em pêssego com texto
  vermelho escuro. Tem o link "Pular para o conteúdo" e o `main id="conteudo"`.
- O menu vem de `NAV` em `src/components/layout/nav.tsx`. **Tela nova no menu** = uma entrada com
  `href`, `label`, a permissão (`action`), a área (`stock`, `operation` ou `settings`) e um ícone do
  Lucide. A ordem e as permissões de `navFor` são as mesmas da tela inicial de cada papel
  (`homeFor`).
- O ícone do item do menu é o `NavIcon`: do clique até a página nova chegar, ele vira o indicador
  de carregando (`useLinkStatus`). As telas não têm `loading.tsx` (regra 10 de `04-desempenho.md`).

## Telas

- **Estrutura**: `PageHeader`, depois o conteúdo em `grid gap-6`. Duas colunas com
  `lg:grid-cols-[…] items-start`, para um cartão curto não esticar até a altura do vizinho.
- **Dinheiro**: `formatBrl` (`src/domain/shared/decimal.ts`) no servidor; `brl` e `priceOrFree`
  (`src/components/ordering/format.ts`) nos componentes do cliente, que recebem o valor como texto
  (`"28.00"`). Nunca montar "R$" à mão.
- **Filtros da URL**: `firstParam` (`src/lib/search-params.ts`); um valor repetido ou vazio vira
  `undefined`.
- **Toque**: alvos de pelo menos 44 px no celular e na cozinha (`h-11`, `size="lg"` ou `xl`).
- **Acessibilidade**: um `h1` por tela, ícones decorativos com `aria-hidden`, o link ativo do menu
  com `aria-current="page"`, anel de foco visível. Os testes de ponta a ponta passam o axe
  (WCAG 2.1 AA) nas telas principais.
- **Texto**: português do Brasil, verbo no botão ("Salvar exceção", "Começar preparo"), e a tela
  vazia explica o próximo passo.
- **Grade que encolhe**: em tela estreita, `grid` sem colunas definidas deixa o filho mais largo
  (uma barra que rola, um botão com `whitespace-nowrap`) esticar a página. Use `grid-cols-1` e
  linhas com `flex-wrap`. Os testes de tela pegam isso em 320 px e com a letra em 200%.
- **Telas que mudam de tamanho**: o cardápio do cliente e a tela Cardápio são testados na matriz de
  [05-testes-de-tela.md](05-testes-de-tela.md). Classe de layout nova nasce de uma asserção
  vermelha ali.
- **Janela modal**: com `aria-modal`, a janela vai para o `body` (`createPortal`) e o `main` fica
  `inert` enquanto ela está aberta, para o foco e a leitura de tela não saírem dela (ver a
  conferência do pedido em `cart.tsx`).
- **Impressão**: `.no-print` some na impressão; a conta da mesa usa `.tab-print` (80 mm ou A4).
  Tudo do casco que não é conteúdo leva `.no-print`, inclusive o que fica fora da tela: o link
  "Pular para o conteúdo" é `fixed` e, quando a folha passa de uma página, o Chromium o imprimia
  em cada página (validação da 021, B2.6). Quem garante é `tests/e2e/print.spec.ts`, que imprime
  cada folha em PDF de 80 mm e lê o texto do PDF.

## Como mudar o padrão

- **Cor nova**: variável no `:root` e no modo escuro, linha no `@theme inline`, par no
  `tokens.test.ts` (texto ou não texto) e linha na tabela acima, no mesmo PR.
- **Componente novo do padrão**: teste primeiro em `src/components/ui/`, depois o componente, e uma
  linha na tabela de componentes.
- **Tela nova**: `PageHeader`, entrada no `NAV` se for para o menu e, se for tela principal, o axe
  no teste de ponta a ponta.

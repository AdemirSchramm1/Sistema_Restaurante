# Plano técnico: 022 — Identidade visual OrderMenu

**Spec**: [spec.md](spec.md) · **Branch**: `claude/021-identidade-ordermenu` · **Data**: 2026-12-02

## Resumo

Troca de tema, fonte de título e marca. Tudo passa pelas camadas que a spec 012 criou: variáveis
de `app/globals.css`, `@theme` do Tailwind, `next/font` em `app/layout.tsx` e o componente de marca
`src/components/layout/brand.tsx`. Nenhuma tela muda de estrutura, nenhuma regra de negócio muda.

## Contexto técnico

Next.js 16.4 (App Router), Tailwind CSS 4 (`@theme`), shadcn/ui, Lucide, `next/font/google`,
Vitest + Testing Library, Playwright (testes de tela com imagem de referência).

## Decisões

- **D1 Cores em OKLCH a partir do hexadecimal do manual.** O teste de contraste lê OKLCH; o valor
  claro de cada token é o hex do manual convertido (4 casas). `tokens.test.ts` ganha o teste "o tema
  segue o manual", que compara cada token claro com o hex do manual (diferença de no máximo 1 em
  0–255 por canal).
- **D2 Exceções de contraste.** `success` `#1B8548` (4,7:1 com branco), `input` `#9C887C` (3,4:1 com
  branco), `chart-2` `#B87A0A` (3,4:1 com creme). O teste do manual lista essas três como exceção
  explícita.
- **D3 Mapeamento dos tokens.** `background`/`card`/`sidebar` brancos, `muted` creme, `border`
  areia, `secondary` areia, `primary` vermelho, `primary-hover` e `primary-soft-foreground` vermelho
  escuro, `primary-soft` e `sidebar-accent` pêssego, `destructive` vinho, `success` verde, `warning`
  âmbar com texto café, `info` azul.
- **D4 Modo escuro adaptado.** Fundo café `#1C1410`, cartão `#261C17`, texto creme, vermelho
  clareado `#F0664B` (5,8:1 sobre café) com texto café nos botões; cores de status clareadas da
  mesma família. Mesmo conjunto de tokens do claro (teste já exige).
- **D5 Marca em SVG.** `BrandMark` desenha num `viewBox` 64×64: puxador, cúpula, prato e comanda
  com serrilha; o reflexo da cúpula e as duas linhas da comanda são vazados por `<mask>` (id por
  `useId`), então o símbolo usa só `currentColor` e funciona na versão principal (vermelho), negativa
  (branco) e no fundo escuro. `BrandLogo` = símbolo + "Order" (texto) + "Menu" (`text-primary`) em
  `font-display font-bold`.
- **D6 Fonte.** `Space_Grotesk` do `next/font/google` com `variable: "--font-space-grotesk"`;
  `--font-display` aponta para ela. Fraunces sai.
- **D7 Raios pelo tema.** `@theme { --radius-lg: 0.625rem; --radius-xl: 1rem; }`: os componentes já
  usam `rounded-lg` em controles e `rounded-xl` em cartões e tabelas; nenhum componente muda de
  classe por causa disso.
- **D8 Hover do botão principal.** `hover:bg-primary-hover` no lugar de `hover:bg-primary/90`
  (manual: vermelho escuro no hover/pressionado).
- **D9 Menu claro.** Os tokens `sidebar*` passam a ser claros; o item ativo usa
  `text-sidebar-primary` (vermelho escuro sobre pêssego, 5,3:1). As telas de entrada usam o painel
  creme (`muted`) com a logo principal.
- **D10 Ícones do navegador.** `app/icon.svg` (cloche branco em quadrado `#D93A1F`, canto 14/64),
  `app/favicon.ico` (16, 32, 48 px) e `app/apple-icon.png` (180 px) gerados do mesmo SVG.

## Riscos

- **Imagens de referência dos testes de tela** mudam todas (cores e fonte). Regravadas com
  `pnpm test:screens:update` na imagem oficial; revisar no PR.
- **Space Grotesk mais larga que a Fraunces** em títulos: os testes de tela (320 px, letra em 200%)
  pegam corte ou rolagem lateral.

## Complexity Tracking

Nenhuma violação.

# Tarefas: 021 — Identidade visual OrderMenu

Ordem: cada tarefa de código começa por um teste vermelho.

## Fase 1 — US2 Paleta e fontes (P1)

- [ ] T001 [US2] Teste: o tema claro segue o manual (cada token igual ao hex, com as 3 exceções de contraste); pares novos `primary-foreground` sobre `primary-hover` e `primary-soft-foreground` sobre `muted`; raios de 10 e 16 px e `--font-display` em Space Grotesk (`src/components/ui/tokens.test.ts`)
- [ ] T002 [US2] `app/globals.css` claro e escuro, `@theme` com raios e fonte; `app/layout.tsx` com Space Grotesk
- [ ] T003 [US2] Teste: botão principal escurece no hover com `bg-primary-hover` (`primitives.test.tsx`)
- [ ] T004 [US2] `Button` com `hover:bg-primary-hover`

## Fase 2 — US1 Marca OrderMenu (P1)

- [ ] T005 [US1] Teste: `PRODUCT_NAME` é "OrderMenu"; `BrandMark` é um SVG decorativo só com `currentColor`; `BrandLogo` tem nome acessível "OrderMenu" e "Menu" na cor da marca (`brand.test.tsx`); casco mostra a logo e o restaurante embaixo (`app-shell.test.tsx`)
- [ ] T006 [US1] `brand.tsx` com o cloche em SVG, `BrandLogo`; casco, telas de entrada e "não encontrado"
- [ ] T007 [US1] Teste: item ativo do menu em `text-sidebar-primary` (`nav.test.tsx`)
- [ ] T008 [US1] Menu claro (`nav.tsx`, `app-shell.tsx`)
- [ ] T009 [US1] `app/icon.svg`, `app/favicon.ico`, `app/apple-icon.png`

## Fase 3 — US3 Acabamento

- [ ] T010 `docs/sistema/03-padroes-do-front.md`, `README.md` e `docs/README.md`
- [ ] T011 Checagens locais de `06-ci-cd.md`; imagens de referência regravadas na imagem oficial
- [ ] T012 PR da feature inteira para revisão do Ademir

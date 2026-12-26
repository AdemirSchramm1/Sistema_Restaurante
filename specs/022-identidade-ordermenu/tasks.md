# Tarefas: 022 — Identidade visual OrderMenu

Ordem: cada tarefa de código começa por um teste vermelho.

## Fase 1 — US2 Paleta e fontes (P1)

- [x] T001 [US2] Teste: o tema claro segue o manual (cada token igual ao hex, com as 3 exceções de contraste); pares novos `primary-foreground` sobre `primary-hover` e `primary-soft-foreground` sobre `muted`; raios de 10 e 16 px e `--font-display` em Space Grotesk (`src/components/ui/tokens.test.ts`)
- [x] T002 [US2] `app/globals.css` claro e escuro, `@theme` com raios e fonte; `app/layout.tsx` com Space Grotesk
- [x] T003 [US2] Teste: botão principal escurece no hover com `bg-primary-hover` (`primitives.test.tsx`)
- [x] T004 [US2] `Button` com `hover:bg-primary-hover`

## Fase 2 — US1 Marca OrderMenu (P1)

- [x] T005 [US1] Teste: `PRODUCT_NAME` é "OrderMenu"; `BrandMark` é um SVG decorativo só com `currentColor`; `BrandLogo` tem nome acessível "OrderMenu" e "Menu" na cor da marca (`brand.test.tsx`); casco mostra a logo e o restaurante embaixo (`app-shell.test.tsx`)
- [x] T006 [US1] `brand.tsx` com o cloche em SVG, `BrandLogo`; casco, telas de entrada e "não encontrado"
- [x] T007 [US1] Teste: item ativo do menu em `text-sidebar-primary` (`nav.test.tsx`)
- [x] T008 [US1] Menu claro (`nav.tsx`, `app-shell.tsx`)
- [x] T009 [US1] `app/icon.svg`, `app/favicon.ico`, `app/apple-icon.png`

## Fase 3 — US3 Acabamento

- [x] T010 `docs/sistema/03-padroes-do-front.md`, `README.md` e `docs/README.md`
- [x] T011 Checagens locais de `06-ci-cd.md`; imagens de referência regravadas na imagem oficial
- [x] T013 [US2] Teste e cozinha nas cores de status do manual (Recebido azul, Em preparo âmbar, Pronto verde)
- [x] T014 [US3] Teste e link de texto no vermelho escuro (achado do axe no e2e do caixa: vermelho sobre o verde suave dá 4,0:1)
- [x] T012 PR da feature inteira para revisão do Ademir. Prova (conferida em 2026-12-26): PR #47, com as decisões que pediam o ok do Ademir na descrição; a última rodada (`680541b`) teve os 23 jobs da CI verdes; merged pelo Ademir em 2026-12-03 (merge `a06c248`). A validação depois do merge está em [`docs/validacao/2026-12-07-022-identidade-visual.md`](../../docs/validacao/2026-12-07-022-identidade-visual.md)

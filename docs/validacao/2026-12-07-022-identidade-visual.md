# Validação da identidade visual OrderMenu (C1.1 a C1.3)

**Data**: 2026-12-07 · **Código validado**: main `3eec604` (contém o PR #47 `22bb69f..a06c248` e o merge da
comanda `72e61b6`) · **Base de comparação**: `22bb69f` · **Só validação**: nada foi alterado no repositório.

Ambiente: contêiner na nuvem, 4 núcleos, Postgres 17 local (Docker), `pnpm build` + `next start` de cada
versão (main na porta 3000, `22bb69f` num worktree com banco próprio na 3001), dados de
`scripts/perf/comandas.mjs` (restaurante na Conta por mesa e restaurante no modo Comanda, com pedidos
na cozinha e caixa aberto). Scripts e saídas brutas em [scripts/validacao/022-identidade-visual/](../../scripts/validacao/022-identidade-visual/). As capturas de tela ficaram fora do repositório (podem mostrar códigos de QR).

## 1. Tabela

| ID | Status | Gravidade | Evidência e notas |
|---|---|---|---|
| C1.1 | Problema | Melhoria | Nenhuma cor fixa fora do tema que precise sair (as 4 que existem são justificadas). `tokens.test.ts`, `contrast.test.ts` e `no-raw-colors.test.ts`: 17 de 17 passam. Todos os pares de texto e fundo usados no código passam 4,5:1 nos dois modos, e o axe (WCAG AA) passa nas telas da comanda nos dois modos (CI do main verde). **Três achados pequenos**: (a) marcador âmbar "Em preparo" da cozinha com 2,2–2,4:1 no modo claro; (b) texto vermelho pequeno em `text-primary` em vez do vermelho escuro, contra a regra do próprio documento; (c) a guarda `no-raw-colors` não pega #hex, `rgb()`, `oklch()` nem valores arbitrários. |
| C1.2 | OK | — | O merge `72e61b6` é exatamente a junção automática dos dois lados, sem conflito: cada arquivo do merge é igual a um lado mais a mudança do outro. O item "Comandas" aparece no menu claro, marcado em pêssego com texto vermelho escuro. As etiquetas "Mesa 12 · Comanda 045/046" ficam nas cores de status novas (azul, âmbar, verde). 82 de 82 testes dos componentes passam. |
| C1.3 | OK | — | Cada tela baixa **2 arquivos de fonte, 69,7 kB** (antes 2 arquivos, 83,6 kB: **−13,9 kB**). As duas fontes usam preload e `font-display: swap`, com fonte reserva ajustada (`size-adjust`). **CLS = 0** no Lighthouse (celular), 3 execuções por tela, no cardápio do cliente, na cozinha e no Caixa, em `22bb69f` e no main, nos dois modos de conta. |

## 2. Evidências por item

### C1.1 Cores fixas e contraste

**Busca de cores escritas direto** em `src/` e `app/` (fora `app/globals.css` e testes), procurando
#hex, `rgb()/rgba()`, `hsl()`, `oklch()/oklab()`, `color-mix()`, classes arbitrárias `-[#…]`, `-[rgb…]`, `-[var(…)]`,
`white/black/transparent` e `style={{ color… }}`:

```
app/layout.tsx:27      { media: "(prefers-color-scheme: light)", color: "#ffffff" }
app/layout.tsx:28      { media: "(prefers-color-scheme: dark)",  color: "#1c1410" }
app/icon.svg:3-11      #D93A1F / #FFFFFF (ícone do navegador)
src/domain/menu/cover-overlay.ts:10   rgb(0 0 0 / …)  (degradê sobre a foto de capa)
src/components/layout/brand.tsx:17-26 fill="white" / stroke="black" / fill="black" (dentro de <mask>)
```

Nenhuma classe arbitrária de cor (`bg-[#…]`) no código. Todas as ocorrências são justificadas:
- `themeColor` não aceita variável CSS e está registrado em `docs/sistema/03-padroes-do-front.md:58-60`.
  Os valores batem com o tema: o branco do fundo e o café `#1C1410` do modo escuro (`globals.css:79`).
- `app/icon.svg` também está registrado ali.
- `cover-overlay.ts` é a camada escura da capa (spec 016, R9) e tem teste de contraste próprio (`coverTextContrast`).
- Em `brand.tsx`, branco e preto são **luminância de máscara**, não cor visível. O símbolo só pinta com `currentColor`, e `brand.test.tsx` confere isso.

**Testes de contraste** (`pnpm exec vitest run src/components/ui/tokens.test.ts src/lib/contrast.test.ts src/components/ui/no-raw-colors.test.ts`): **17 de 17 passam**. Isso inclui: modo claro e modo escuro com texto ≥ 4,5:1, borda de campo, foco e barras ≥ 3:1, "cada token do modo claro é a cor do manual" e "as exceções usam a cor trocada".

**Uso real dos tokens** (script `scripts/usage.mts` lê `globals.css` com o próprio `src/lib/contrast.ts`
e cruza com as classes usadas no código). Todos os `text-X` e todos os pares `bg-X` + `text-Y` na mesma
classe passam 4,5:1 nos dois modos. As três exceções que o script aponta em `product-cost-table.tsx:22-24`
são falso positivo: a barra e o texto ficam em elementos separados.

**Telas da comanda**: `tests/screens/comandas.spec.ts` roda o axe (WCAG 2.1 A/AA, `seriousViolations`)
em todas as etapas (Comandas, folhas de QR, garçom, tablet, cozinha, Caixa, celular pela comanda), nos
modos claro e escuro (`comandas.spec.ts:27-31`, laços em `:96-231`). No main `3eec604` os 8 jobs `telas`
(chromium e webkit) passaram ([run 47699843045](https://github.com/AdemirSchramm1/Sistema_Restaurante/actions/runs/47699843045)).
O axe não mede o contraste de elementos que não são texto (WCAG 1.4.11), por isso fiz a conta abaixo à mão.

**Achado (a), marcador âmbar da cozinha.** A etapa "Em preparo" usa `bg-warning` (bolinha) e `border-l-warning`
(faixa do cartão) em `kitchen-board.tsx:55,163,180`. Âmbar `#E09B12`:

| Par | Claro | Escuro | Mínimo |
|---|---|---|---|
| `warning` sobre `card` (faixa do cartão) | **2,37** | 9,03 | 3 |
| `warning` sobre `muted` (bolinha no fundo creme da coluna) | **2,22** | 8,15 | 3 |
| `info` / `success` sobre `card` | 5,17 / 4,67 | 6,61 / 7,54 | 3 |

Captura: `cozinha-3-etapas-claro.png` (fora do repositório). A etapa também está escrita no título da coluna,
então o pedido não fica ilegível. Mas é o mesmo caso que levou o `chart-2` a usar `#B87A0A` (FR-004), e o par não está no `tokens.test.ts`.

**Achado (b), texto vermelho pequeno.** O documento (`03-padroes-do-front.md`, tabela de tokens) e a spec 022, FR-004, dizem que
"texto vermelho pequeno é sempre o vermelho escuro" (`primary-soft-foreground`). Usam `text-primary` em 14 px:
- "Baixar imagem" na folha de QR das comandas (`tab-cards/card-qr-card.tsx:30`) e das mesas (`ordering/table-qr-card.tsx:41,48`)
- os links de produto e o "Definir preço" no painel de custos (`costs/product-cost-table.tsx:27`)
- o resumo "ver" do quadro do cardápio (`menu/menu-board.tsx:94`)
- `supplier-items.tsx:253`
- `Button variant="link"` (`ui/button.tsx:18`)

Medido no navegador (`scripts/redtext.mjs`): todos aparecem sobre fundo branco, com 4,59:1. Passam a
WCAG AA, mas por 0,09. Sobre o creme `muted` daria 4,29:1 (abaixo do mínimo), e nada impede esse uso.

**Achado (c), a guarda não cobre o pedido do item.** O regex de `no-raw-colors.test.ts:15-20` só pega a paleta
do Tailwind (`bg-red-500`, `text-white`…). Um `bg-[#D93A1F]`, um `style={{ color: "#fff" }}` ou um `oklch()` num `.tsx` passariam sem
falha. Hoje o código está limpo (busca acima), mas só a busca manual garante isso.

### C1.2 Junção da comanda com a cara nova (merge `72e61b6`)

Pais do merge: `a06c248` (identidade) e `fc9f03f` (comanda), com base comum `22bb69f`.
`git merge-tree --write-tree a06c248 fc9f03f` refaz a junção sem conflito, e `git diff` entre esse resultado e `72e61b6` é vazio.

| Arquivo | Identidade (base → a06c248) | Comanda (base → fc9f03f) | Merge × identidade | Merge × comanda |
|---|---|---|---|---|
| `nav.tsx` | +1 −1 (item ativo `text-sidebar-primary`) | +22 −4 (entrada Comandas, `cardMode`) | +22 −4 = mudança da comanda | +1 −1 = mudança da identidade |
| `app-shell.tsx` | +4 −3 (`<Brand restaurant>`) | +4 (`cardMode` repassado) | +4 | +4 −3 |
| `kitchen-board.tsx` | +5 −5 (etapas info/warning/success) | +12 −6 (`orderPlace`, comanda) | +12 −6 | +5 −5 |

As mudanças ficam em trechos diferentes de cada arquivo, e nenhuma linha de um lado foi perdida.

**No navegador (main, restaurante no modo Comanda, gerente):**
- Menu claro: "Comandas" aparece depois de Mesas, na área Configuração. Na tela Comandas é o único `aria-current="page"`, com `bg-sidebar-accent text-sidebar-primary` (pêssego e vermelho escuro, 5,28:1; no escuro 8,38:1). Capturas: `menu-lateral-comandas-claro.png` (fora do repositório), `menu-lateral-comandas-escuro.png` (fora do repositório), `menu-comandas-claro.png` (fora do repositório).
- Cozinha: os cartões "Pedido 2, Mesa 12 · Comanda 046" (Recebidos, faixa azul; depois de "Começar preparo", faixa âmbar) e "Pedido 1, Mesa 12 · Comanda 045" (Prontos, faixa verde). A cor da faixa foi lida do estilo calculado de cada `article`. Capturas: `cozinha-comanda-claro.png` (fora do repositório), `cozinha-3-etapas-claro.png` (fora do repositório), `cozinha-3-etapas-escuro.png` (fora do repositório).
- Garçom (Prontos): "Mesa 12 · Comanda 045, pedido 1" com faixa verde. Captura: `garcom-prontos-comanda-claro.png` (fora do repositório).
- A etiqueta de origem é texto café em Space Grotesk sobre o cartão branco (18,15:1). A cor de status fica só na faixa e na bolinha, e a bolinha âmbar é o achado (a) do C1.1.

**Testes** (`pnpm exec vitest run src/components/layout src/components/ordering/kitchen-board.test.tsx src/components/ordering/ready-list src/domain/ordering/order-origin`):
**10 arquivos, 82 de 82 passam** ([saída](../../scripts/validacao/022-identidade-visual/c12-tests.txt)). Entre eles estão:
- item ativo com `bg-sidebar-accent` e `text-sidebar-primary` (`nav.test.tsx:157`)
- "o gerente vê Comandas depois de Mesas" e "o link… fica marcado nela" (`nav.test.tsx:238-258`)
- "casco no modo Comanda: o menu do gerente ganha Comandas" (`app-shell.test.tsx:125`)
- "cada etapa tem a cor de status do manual" (`kitchen-board.test.tsx:179-181`)
- "cozinha com comanda" com "Mesa 12 · Comanda 045", "Mesa 12 · tablet · Comanda 046" e "Comanda 047 · celular" (`kitchen-board.test.tsx:324-326`)

Nenhum teste junta as duas coisas (Comandas ativo **e** a classe de cor), mas é o mesmo código de item ativo, e a captura mostra o resultado.

### C1.3 Fontes e CLS

**Configuração** (`app/layout.tsx:11-17`): `next/font/google`, Inter (variável) e Space Grotesk 500/600/700, só `latin`, `display: "swap"`.
No CSS gerado, os pesos 500, 600 e 700 da Space Grotesk apontam para o **mesmo arquivo** (fonte variável), e as duas fontes têm fonte reserva com
`size-adjust` (Inter 107,12%, Space Grotesk 109,69%), o que evita salto na troca. Os subconjuntos latin-ext,
vietnamita, grego e cirílico ficam declarados com `unicode-range` e não são baixados em português.

**Arquivos baixados por tela** (Playwright, perfil celular 412×823, cache vazio, bytes transferidos pelo CDP; `scripts/fonts.mjs`):

| Tela | `22bb69f` | main | Preload | swap |
|---|---|---|---|---|
| Cardápio do cliente (QR da mesa) | 2 arq., 83,6 kB (Inter 47,6 + Fraunces 36,0) | 2 arq., 69,7 kB (Inter 47,6 + Space Grotesk 22,1) | as 2 | sim |
| Cardápio do cliente (QR da comanda) | não existe | 2 arq., 69,7 kB | as 2 | sim |
| Cozinha (mesa / comanda) | 2 arq., 83,6 kB | 2 arq., 69,7 kB | as 2 | sim |
| Caixa (mesa / comanda) | 2 arq., 83,6 kB | 2 arq., 69,7 kB | as 2 | sim |

**Lighthouse 12.8.2**, `--form-factor=mobile` (lentidão simulada padrão), 3 execuções por tela. As telas da equipe foram medidas com o cookie do gerente.

| Tela | CLS `22bb69f` | CLS main | Nota de desempenho (3 execuções), base → main | Auditoria font-display |
|---|---|---|---|---|
| Cardápio do cliente (mesa) | 0 / 0 / 0 | 0 / 0 / 0 | 0,92 0,92 0,92 → 0,97 0,92 0,97 | passa |
| Cardápio do cliente (comanda) | não existe | 0 / 0 / 0 | → 0,91 0,93 0,92 | passa |
| Cozinha (mesa) | 0 / 0 / 0 | 0 / 0 / 0 | 0,98 0,97 0,94 → 0,96 0,90 0,97 | passa |
| Cozinha (comanda) | não existe | 0 / 0 / 0 | → 0,98 0,98 0,89 | passa |
| Caixa (mesa) | 0 / 0 / 0 | 0 / 0 / 0 | 0,91 0,94 0,94 → 0,93 0,95 0,98 | passa |
| Caixa (comanda) | não existe | 0 / 0 / 0 | → 0,94 0,99 0,98 | passa |

**Teste mais duro, com a fonte atrasada 2 s** para forçar a troca da fonte reserva pela fonte final (`scripts/cls-slowfont.mjs`):
- Cardápio: CLS 0 nas duas versões.
- Caixa: 0 no main e 0,00005 na base.
- Cozinha: 0,0187 no main e 0,0196 na base. O salto vem do bloco "Esgotado hoje" (`DETAILS`), igual nas duas versões, e fica bem abaixo de 0,1.

Limite: servidor local, sem rede real nem CDN. LCP e nota variam de uma execução para outra, por isso as comparações acima são só de CLS e de bytes.

## 3. Problemas

Os três são do C1.1, com gravidade **Melhoria**: nenhum quebra a WCAG AA para texto, e o axe passa.

### P1 · Marcador âmbar "Em preparo" abaixo de 3:1 no modo claro
- **O que acontece**: na cozinha, a bolinha e a faixa da coluna "Em preparo" usam o âmbar do manual `#E09B12`, que dá 2,37:1 no cartão branco e 2,22:1 no creme. Azul e verde passam. O caso é o mesmo que levou o `chart-2` a usar um âmbar mais escuro.
- **Como reproduzir**: modo claro, `/pedidos/cozinha`, apertar "Começar preparo" num pedido. Ou rodar `pnpm exec tsx scripts/graphic.mts <repo> warning:card:3 warning:muted:3` (script em `scripts/`).
- **Correção proposta**: um token `warning-strong` para marcas sem texto (claro `#B87A0A`, como o `chart-2`; escuro igual ao `warning`), usado em `STAGE.warning` de `kitchen-board.tsx`. Registrar a 4ª exceção na tabela do `03-padroes-do-front.md`. O fundo `bg-warning` com texto café continua igual (7,66:1).

### P2 · Texto vermelho pequeno no vermelho da marca
- **O que acontece**: links de 14 px ("Baixar imagem" das folhas de QR de comandas e mesas, links do painel de custos, `menu-board`, `supplier-items`, `Button variant="link"`) usam `text-primary`, com 4,59:1 sobre o branco. A regra do documento manda usar o vermelho escuro. Sobre o creme o contraste cairia para 4,29:1.
- **Como reproduzir**: `/pedidos/comandas/imprimir` ou `/estoque/custos` no modo claro; inspecionar a cor do link.
- **Correção proposta**: trocar `text-primary` por `text-primary-soft-foreground` nesses links e no `variant="link"`. Preço em 16 px semibold e a palavra "Menu" da logo continuam em `text-primary` (texto grande ou marca, como o manual permite).

### P3 · A guarda de cores não pega #hex, rgb(), oklch() nem valores arbitrários
- **O que acontece**: `no-raw-colors.test.ts` só reconhece a paleta do Tailwind. Uma cor arbitrária entraria sem falha, e o item C1.1 hoje depende de busca manual.
- **Como reproduzir**: colocar `className="bg-[#D93A1F]"` ou `style={{ color: "#fff" }}` num componente e rodar o teste. Ele continua verde.
- **Correção proposta**: estender o regex para `-\[(#|rgb|hsl|oklch|color:)`, `#[0-9a-f]{3,8}`, `rgb(`, `hsl(` e `oklch(` em `app/` e `src/` (fora `globals.css`), com uma lista explícita de exceções iguais às do documento (`themeColor`, `icon.svg`, `cover-overlay.ts`, máscara da `brand.tsx`).

## 4. Plano de correção (um PR por problema, cada um começando pelo teste que falha)

1. **PR P1, marcador âmbar**: teste novo em `tokens.test.ts` com os pares de marca de etapa (`warning-strong`, `info` e `success` sobre `card` e `muted`, ≥ 3:1, nos dois modos). Ele falha com o `warning` de hoje (2,37). Depois o `kitchen-board.test.tsx` passa a esperar `border-l-warning-strong`. Por fim o token em `globals.css`, a troca no quadro e a exceção no `03-padroes-do-front.md`. A imagem de referência da cozinha não existe nos testes de tela, então nada a regravar.
2. **PR P2, vermelho escuro no texto pequeno**: teste em `primitives.test.tsx` (`variant="link"` usa `text-primary-soft-foreground`) e um teste de varredura (texto `text-sm`/`text-xs` com `text-primary` é proibido), que falha nos 6 arquivos. Depois a troca das classes. As imagens de referência afetadas são só as de telas com esses links; se mudarem, regravar na imagem oficial.
3. **PR P3, guarda de cores completa**: em `no-raw-colors.test.ts`, os casos "reconhece `bg-[#…]`, `#fff`, `rgb()` e `oklch()`" primeiro (falham com o regex atual). Depois o regex novo e a lista de exceções; o teste do repositório continua verde porque o código já está limpo. Atualizar a frase "Cor crua é proibida" do documento.

Nenhum PR foi aberto: aguardando o seu sim.

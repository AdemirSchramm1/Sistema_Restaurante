"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import type { AccessOrderView, MenuProduct, MenuView } from "@/application/ordering/menu";
import type { CustomerMenu } from "@/domain/menu/customer-menu";
import { normalizeDescription } from "@/domain/inventory/description";
import { Input } from "@/components/ui/input";
import { onDemand } from "@/components/ui/on-demand";
import { AccessTimer } from "./access-timer";
import { AutoRefresh } from "./auto-refresh";
import type { PeekCardFn, SubmitFn } from "./cart";
import { CartPanel } from "./cart-panel";
import { addToCart, cartTotal, choiceKey, type CartLine, type CartLineData } from "./cart-state";
import { brl } from "./format";
import { quickAdd } from "@/domain/ordering/quick-add";
import type { Appearance } from "@/application/menu/ports";
import { MenuHeader } from "./menu-header";
import { DishOptions } from "./dish-options";
import { MyOrders } from "./my-orders";
import { ProductCard } from "./product-card";
import { SectionBar, sectionAnchor } from "./section-bar";
import type { ListCardOrdersFn } from "./tablet-card-orders";

/**
 * "Pedidos enviados" do tablet no modo Comanda (spec 021, US5-7): fora do JavaScript do cardápio no
 * modo Conta por mesa e no celular (validação da 021, B8.1). O servidor desenha a parte; o arquivo
 * dela chega quando o navegador liga a tela.
 */
const TabletCardOrders = onDemand(() => import("./tablet-card-orders").then((m) => m.TabletCardOrders));

/** O tablet no modo Comanda (spec 021, US5): ler a comanda antes de enviar e em Pedidos enviados. */
export type TabletCards = { peek: PeekCardFn; list: ListCardOrdersFn };

/**
 * Cartões por linha (spec 016, R10): linhas no celular, 3 colunas a partir de 600 px (e ao lado do
 * carrinho a partir de 1024 px) e 4 a partir de 1280 px.
 */
const CARDS = "grid grid-cols-1 gap-3 tab:grid-cols-3 xl:grid-cols-4";
/** Quanto tempo a linha que mudou fica destacada no carrinho (US3-3). */
const HIGHLIGHT_MS = 600;
/** Quantas fotos carregam junto com a página; as outras, só quando chegam perto da tela (US6.10). */
const EAGER_PHOTOS = 2;

/**
 * Seção que está na tela, para marcar na barra. Vale a última que cruzou a faixa logo abaixo da
 * barra; sair da faixa não desmarca, para a barra nunca ficar sem seção no meio da rolagem. A seção
 * tocada na barra fica marcada até a pessoa rolar de novo, mesmo que a página não chegue até ela.
 */
function useCurrentSection(anchors: readonly string[]) {
  const [current, setCurrent] = useState<string | null>(null);
  const pinned = useRef(false);
  const key = anchors.join(" ");
  const pick = useCallback((id: string) => {
    pinned.current = true;
    setCurrent(id);
  }, []);
  // A pessoa voltou a rolar: a posição da página manda de novo.
  useEffect(() => {
    const unpin = () => {
      pinned.current = false;
    };
    const events = ["wheel", "touchstart", "keydown"] as const;
    for (const e of events) window.addEventListener(e, unpin, { passive: true });
    return () => {
      for (const e of events) window.removeEventListener(e, unpin);
    };
  }, []);
  // No fim da página a última seção pode não chegar à faixa (cardápio curto, spec 016): ela vale.
  useEffect(() => {
    if (!key) return;
    const last = key.split(" ").at(-1)!.slice("secao-".length);
    const onScroll = () => {
      if (!pinned.current && window.scrollY > 0 && atBottom()) setCurrent(last);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [key]);
  useEffect(() => {
    if (!key || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const seen = entries.find((e) => e.isIntersecting);
        if (seen && !pinned.current) setCurrent(seen.target.id.slice("secao-".length));
      },
      { rootMargin: "-64px 0px -60% 0px" },
    );
    // As âncoras só existem com os títulos na tela, então cada uma tem o seu h2.
    for (const id of key.split(" ")) observer.observe(document.getElementById(id)!);
    return () => observer.disconnect();
  }, [key]);
  return { current, pick };
}

/** A página está rolada até o fim (com 2 px de folga). */
const atBottom = () => window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;

/** Abaixo desta linha (a barra de seções) começa o que o cliente está vendo. */
const TOP_LINE = 64;

/**
 * Girar o aparelho muda a largura e a altura de tudo que está acima; sem isto, o cliente cairia em
 * outro ponto do cardápio (spec 013, US6.8). Guarda o primeiro título ou cartão à vista a cada
 * rolagem e volta a ele quando a largura muda. Só a altura mudar (a barra do navegador some ao
 * rolar) não mexe em nada.
 */
function useKeepPlaceOnRotate(): void {
  useEffect(() => {
    let place: Element | null = null;
    let bottom = false;
    let width = window.innerWidth;
    const onScroll = () => {
      // No fim da página, o que está à vista é o fim: ao girar, volta ao fim (spec 016).
      bottom = window.scrollY > 0 && atBottom();
      place =
        window.scrollY > 0
          ? ([...document.querySelectorAll("[data-place]")].find(
              (el) => el.getBoundingClientRect().bottom > TOP_LINE,
            ) ?? null)
          : null;
    };
    const onResize = () => {
      if (window.innerWidth === width) return;
      width = window.innerWidth;
      // O que estava no topo volta ao topo; se a página não rolar até lá, ela para no fim, com ele à
      // vista. Sem nada marcado no fim da página (cardápio curto), volta ao fim (spec 016).
      if (place) place.scrollIntoView({ block: "start" });
      else if (bottom) window.scrollTo(0, document.documentElement.scrollHeight);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
    };
  }, []);
}

/**
 * Cardápio do cliente, sem login (spec 009 US2/US3, spec 010 US3, spec 013 US6): seções com barra
 * no topo, cartões com foto e descrição, busca, tela do prato com botões, carrinho, tempo do acesso
 * e "Meus pedidos". O carrinho fica no estado desta tela: a atualização automática troca o cardápio
 * sem mexer nele.
 */
export function MenuApp(
  props:
    | {
        menu: MenuView;
        orders: AccessOrderView[];
        submit: SubmitFn;
        preview?: false;
        /** Tablet da mesa (spec 016, US5): avisos para a tela do tablet. */
        onSent?: () => void;
        onCartChange?: (items: number) => void;
        /** Tablet no modo Comanda (spec 021, US5). */
        cards?: TabletCards;
      }
    /** Pré-visualização da equipe (spec 013, US5): o mesmo cardápio, sem mesa, sem tempo e sem envio. */
    | {
        menu: CustomerMenu<MenuProduct> & { restaurantName?: string; appearance?: Appearance };
        preview: true;
      },
) {
  const { menu } = props;
  const live = props.preview ? null : props;
  const previewTop =
    props.preview && props.menu.appearance && props.menu.restaurantName
      ? { restaurantName: props.menu.restaurantName, appearance: props.menu.appearance }
      : null;
  const [lines, setLines] = useState<CartLine[]>([]);
  /** O envio ficou sem resposta: nada entra no carrinho até o servidor responder (Cart). */
  const [locked, setLocked] = useState(false);
  const tablet = live?.menu.mode === "TABLET";
  const onCartChange = live?.onCartChange;
  useEffect(() => onCartChange?.(lines.length), [lines.length, onCartChange]);
  const [open, setOpen] = useState<MenuProduct | null>(null);
  const [q, setQ] = useState("");
  const search = useRef<HTMLInputElement>(null);
  // Num celular lento, a pessoa pode digitar antes de a página ficar pronta: o que já está no campo vale.
  useEffect(() => {
    const typed = search.current?.value;
    if (typed) setQ(typed);
  }, []);
  const [expired, setExpired] = useState(false);
  const [announce, setAnnounce] = useState("");
  const [highlight, setHighlight] = useState<string | null>(null);
  const highlightTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // O destaque para junto com a tela (o tablet remonta o cardápio a cada cliente).
  useEffect(() => () => clearTimeout(highlightTimer.current), []);
  /** Põe no carrinho, anuncia o total para o leitor de tela e destaca a linha (US3-3). */
  const put = (data: CartLineData) => {
    const next = addToCart(lines, data);
    setLines(next);
    setAnnounce(`${data.name} no carrinho. Total ${brl(cartTotal(next).toFixed(2))}`);
    setHighlight(choiceKey(data));
    clearTimeout(highlightTimer.current);
    highlightTimer.current = setTimeout(() => setHighlight(null), HIGHLIGHT_MS);
  };

  const query = normalizeDescription(q);
  const all = menu.sections.flatMap((s) => s.products);
  const shown = query ? all.filter((p) => normalizeDescription(p.name).includes(query)) : all;
  const titled = menu.showSectionTitles && !query && !open && !expired;
  useKeepPlaceOnRotate();
  const { current, pick } = useCurrentSection(titled ? menu.sections.map((s) => sectionAnchor(s.id)) : []);
  /** As primeiras fotos na ordem da tela. */
  const eager = new Set(
    shown
      .filter((p) => p.photo)
      .slice(0, EAGER_PHOTOS)
      .map((p) => p.id),
  );
  const cards = (products: readonly MenuProduct[]) =>
    products.map((p) => (
      <ProductCard
        key={p.id}
        product={p}
        eager={eager.has(p.id)}
        onQuickAdd={() => add(p)}
        onOpen={() => setOpen(p)}
        locked={locked}
      />
    ));
  const add = (p: MenuProduct) => {
    const r = quickAdd(p);
    if (r.kind === "ADD") put(r.line);
    else setOpen(p);
  };

  return (
    <div className="grid grid-cols-1 gap-5">
      {live ? (
        <MenuHeader
          restaurantName={live.menu.restaurantName}
          // Pelo QR code da comanda, o topo mostra a comanda no lugar da mesa (spec 021, US6-1).
          title={live.menu.cardLabel ?? `Mesa ${live.menu.tableName}`}
          appearance={live.menu.appearance}
        >
          {live.menu.expiresAt ? (
            <AccessTimer
              key={live.menu.serverNow}
              serverNow={live.menu.serverNow}
              expiresAt={live.menu.expiresAt}
              unsent={lines.map((l) => ({ name: l.name, quantity: l.quantity }))}
              onExpire={() => setExpired(true)}
              card={live.menu.cardLabel !== undefined}
            />
          ) : null}
        </MenuHeader>
      ) : (
        <div className="grid grid-cols-1 gap-2">
          <p
            role="status"
            className="rounded-lg bg-warning-soft px-3 py-2 text-center text-sm font-medium text-warning-soft-foreground"
          >
            Pré-visualização: pedidos não são enviados
          </p>
          {previewTop ? (
            <MenuHeader
              restaurantName={previewTop.restaurantName}
              title="Cardápio"
              appearance={previewTop.appearance}
            />
          ) : (
            <h1 className="font-display text-3xl font-semibold tracking-tight">Cardápio</h1>
          )}
        </div>
      )}

      {/* O tablet se atualiza pelo sinal dele (spec 016, R5), não pela página inteira. */}
      {live && !expired && !tablet && <AutoRefresh seconds={10} />}

      <div
        data-testid="menu-layout"
        className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start lg:gap-6"
      >
        <div className="grid min-w-0 grid-cols-1 gap-5">
          {!expired &&
            (open ? (
              <DishOptions
                product={open}
                locked={locked}
                onClose={() => setOpen(null)}
                onAdd={(line) => {
                  put(line);
                  setOpen(null);
                }}
              />
            ) : (
              <>
                <Input
                  type="search"
                  ref={search}
                  aria-label="Buscar no cardápio"
                  placeholder="Buscar no cardápio"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  className="h-11 text-base"
                />
                {titled ? (
                  <>
                    <SectionBar sections={menu.sections} current={current} onPick={pick} />
                    {menu.sections.map((section) => (
                      <section key={section.id ?? "outros"} className="grid grid-cols-1 gap-3">
                        <h2
                          id={sectionAnchor(section.id)}
                          data-place
                          className="scroll-mt-20 font-display text-2xl font-semibold tracking-tight"
                        >
                          {section.name}
                        </h2>
                        <ul className={CARDS} aria-label={section.name}>
                          {cards(section.products)}
                        </ul>
                      </section>
                    ))}
                  </>
                ) : (
                  <ul className={CARDS} aria-label="Cardápio">
                    {cards(shown)}
                    {shown.length === 0 && (
                      <li className="text-sm text-muted-foreground">Nada com esse nome.</li>
                    )}
                  </ul>
                )}
              </>
            ))}
          {live?.cards ? (
            // O resto do tablet liga sem esperar o arquivo desta parte, que fica no fim do cardápio.
            <Suspense fallback={null}>
              <TabletCardOrders list={live.cards.list} />
            </Suspense>
          ) : (
            live && <MyOrders orders={live.orders} title={tablet ? "Pedidos enviados" : "Meus pedidos"} />
          )}
        </div>
        {!expired &&
          (!live || live.menu.ordersLeft === null || live.menu.ordersLeft > 0 ? (
            <CartPanel
              lines={lines}
              onChange={setLines}
              submit={live?.submit ?? null}
              onSent={live?.onSent}
              highlight={highlight}
              onLockChange={setLocked}
              card={live?.cards}
            />
          ) : (
            <p role="status" className="rounded-xl bg-muted p-4 text-center">
              Chame um garçom para continuar pedindo.
            </p>
          ))}
      </div>
      <p role="status" aria-label="Carrinho" className="sr-only">
        {announce}
      </p>
    </div>
  );
}

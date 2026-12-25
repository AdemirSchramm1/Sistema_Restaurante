import { createElement, lazy, type ComponentType } from "react";

type Loaded = { default: ComponentType };

/**
 * Componente que chega por `import()` só quando a tela mostra (validação da 021, B8.1): fica fora do
 * JavaScript inicial da tela que não o mostra, como o Ler comanda no Caixa do modo Conta por mesa
 * (docs/sistema/04-desempenho.md, regra 13). Serve também para o que o servidor desenha: o servidor
 * espera o componente e manda a tela pronta; o navegador baixa o arquivo dele ao ligar a tela.
 *
 * `preload()` adianta o download antes do toque (ex.: o carrinho ganhou o primeiro item). Já baixado,
 * o componente aparece no mesmo toque, sem `fallback` e sem a espera de 300 ms que o React dá depois
 * dele (regra 10). Quem mostra o componente muda o estado numa transição (`startTransition`): ainda
 * não baixado, a tela fica como está até ele chegar. Sem rede, o erro do `preload` fica para quando
 * a tela mostrar o componente, que tenta de novo.
 *
 * No lugar do `next/dynamic`, cujo código (uns 4,5 kB) iria para toda tela que importa o arquivo.
 */
export function onDemand<C extends ComponentType<never>>(load: () => Promise<C>) {
  let loaded: Loaded | undefined;
  let loading: Promise<Loaded> | undefined;
  const fetch = () =>
    (loading ??= load().then(
      // O `lazy` aceita só componente de props quaisquer; quem usa recebe o tipo original (abaixo).
      (component) => (loaded = { default: component as unknown as ComponentType }),
      (error: unknown) => {
        loading = undefined;
        throw error;
      },
    ));
  const Lazy = lazy(() => {
    const ready = loaded;
    // O `preload` ainda a caminho pode falhar sem rede: mostrar tenta de novo.
    if (!ready) return fetch().catch(() => fetch());
    // Já baixado: o `then` responde na hora, e o React desenha sem suspender.
    return { then: (done: (m: Loaded) => void) => done(ready) } as unknown as Promise<Loaded>;
  });
  function OnDemand(props: object) {
    return createElement(Lazy, props);
  }
  const preload = (): Promise<void> =>
    fetch().then(
      () => undefined,
      () => undefined,
    );
  return Object.assign(OnDemand as unknown as C, { preload });
}

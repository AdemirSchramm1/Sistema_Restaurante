/**
 * Esqueleto de uma tela da equipe enquanto a página nova não chega (spec 020, US3): o título e
 * alguns blocos no lugar do conteúdo. Só aparece na navegação; a atualização automática roda numa
 * transição e mantém a tela antiga.
 */
export function ScreenLoading() {
  return (
    <div data-testid="tela-carregando" aria-busy="true" className="grid gap-6">
      <p role="status" className="sr-only">
        Carregando a tela…
      </p>
      <div aria-hidden="true" className="grid gap-2">
        <div className="h-9 w-56 animate-pulse rounded-md bg-muted motion-reduce:animate-none" />
        <div className="h-4 w-80 max-w-full animate-pulse rounded bg-muted motion-reduce:animate-none" />
      </div>
      <div aria-hidden="true" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-40 animate-pulse rounded-xl bg-muted motion-reduce:animate-none" />
        ))}
      </div>
    </div>
  );
}

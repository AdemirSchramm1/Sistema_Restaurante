/**
 * Link do QR code impresso na comanda (spec 021, US6). Passa para `/cardapio/comanda/{código}`, onde
 * o navegador manda o cookie do acesso anterior (que só vale em `/cardapio`) para ser encerrado.
 */
export async function GET(_req: Request, ctx: RouteContext<"/c/[code]">) {
  const { code } = await ctx.params;
  return new Response(null, {
    status: 307,
    headers: {
      Location: `/cardapio/comanda/${encodeURIComponent(code)}`,
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}

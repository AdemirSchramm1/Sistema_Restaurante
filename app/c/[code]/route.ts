/** Esqueleto (spec 021, T047). */
export async function GET(_req: Request, _ctx: { params: Promise<{ code: string }> }) {
  return new Response(null, { status: 500 });
}

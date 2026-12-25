/**
 * IP do cliente para os limites (spec 023, FR-003; spec 028, FR-003; ADR 0010): o primeiro endereço
 * do `X-Forwarded-For`. Na Vercel quem grava esse cabeçalho é a Vercel, que descarta o que o cliente
 * mandou (https://vercel.com/docs/headers/request-headers): o IP não pode ser forjado.
 *
 * Fora da Vercel: atrás de um proxy que sobrescreve o cabeçalho (nginx com
 * `proxy_set_header X-Forwarded-For $remote_addr`), vale igual. Sem proxy, ou atrás de um que só
 * acrescenta (`$proxy_add_x_forwarded_for`), o cliente escolhe o primeiro endereço e os limites por
 * IP não valem nada; os limites por e-mail e por código (comanda, mesa, tablet) continuam valendo.
 * Atrás de outro CDN na frente da Vercel (Cloudflare), o IP é o do CDN: todos dividem a contagem.
 */
export function clientIp(headers: Headers): string | null {
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null;
}

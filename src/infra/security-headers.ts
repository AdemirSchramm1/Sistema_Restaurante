/**
 * Cabeçalhos de segurança de toda resposta (docs/sistema/08-deploy.md, passo 8.2), ligados em
 * `next.config.ts`. A moldura (`frame-ancestors 'self'`) fica liberada só para o próprio site: a
 * pré-visualização do cardápio do gerente abre o cardápio do cliente num `iframe`.
 */
export const SECURITY_HEADERS: ReadonlyArray<{ key: string; value: string }> = [
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
  // O leitor de QR do tablet e da comanda usa a câmera; nada usa microfone, localização ou pagamento.
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

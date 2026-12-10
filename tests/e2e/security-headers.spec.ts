import { expect, test } from "@playwright/test";

/**
 * O servidor de verdade manda os cabeçalhos de segurança (docs/sistema/08-deploy.md, passo 8.2) e
 * não anuncia o framework. Vale para a tela pública de entrar e para uma rota de API.
 */
for (const path of ["/entrar", "/api/tela/carimbo?tela=cozinha"]) {
  test(`cabeçalhos de segurança em ${path}`, async ({ request }) => {
    const res = await request.get(path, { maxRedirects: 0 });
    const h = res.headers();
    expect(h["x-frame-options"]).toBe("SAMEORIGIN");
    expect(h["content-security-policy"]).toBe("frame-ancestors 'self'");
    expect(h["permissions-policy"]).toBe("camera=(self), microphone=(), geolocation=(), payment=(), usb=()");
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(h["strict-transport-security"]).toBe("max-age=63072000; includeSubDomains");
    expect(h["x-powered-by"]).toBeUndefined();
  });
}

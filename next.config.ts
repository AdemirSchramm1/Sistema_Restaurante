import type { NextConfig } from "next";
import { SECURITY_HEADERS } from "./src/infra/security-headers";

const nextConfig: NextConfig = {
  // Cache Components fica desligado na feature 001 (constituição, VII: simplicidade).
  // Todas as telas são dinâmicas e dependem da sessão.
  serverExternalPackages: ["pg"],
  // Não anuncia o framework (`X-Powered-By: Next.js`) e manda os cabeçalhos de segurança em toda
  // resposta (docs/sistema/08-deploy.md, passo 8.2).
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: [...SECURITY_HEADERS] }];
  },
  experimental: {
    // Faz o aviso de atualização do Next.js sugerir só correções de segurança.
    agentUpgrade: "security",
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

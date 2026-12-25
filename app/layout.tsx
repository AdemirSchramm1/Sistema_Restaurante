import type { Metadata, Viewport } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import { PRODUCT_NAME } from "@/components/layout/brand";
import { OfflineNavigationNotice } from "@/components/layout/offline-navigation-notice";
import "./globals.css";

/*
 * Fontes do manual OrderMenu (spec 022): Inter no texto e Space Grotesk na logo, nos títulos e nos
 * números grandes. O next/font baixa os arquivos no build e serve do próprio sistema, sem pedido ao
 * Google no navegador e sem a página pular quando a fonte chega.
 */
const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--font-inter" });
/*
 * Sem lista de pesos: a Space Grotesk é um arquivo variável e vira uma só face com a faixa 300–700.
 * Uma face por peso (500, 600, 700) apontando para o mesmo arquivo fazia o Chromium às vezes desenhar
 * o título 600 com outro peso, e a imagem de referência falhava (docs/sistema/03-padroes-do-front.md).
 */
const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-space-grotesk",
});

export const metadata: Metadata = {
  title: { default: PRODUCT_NAME, template: `%s · ${PRODUCT_NAME}` },
  description: "Estoque, cardápio, pedidos e caixa do restaurante",
};

/** Cor da barra do navegador no celular: o branco do fundo (claro) e o café (escuro). */
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#1c1410" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={`${inter.variable} ${spaceGrotesk.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">
        {children}
        {/* Clique num link sem internet (`Link`): em toda tela, inclusive entrar e criar conta. */}
        <OfflineNavigationNotice />
      </body>
    </html>
  );
}

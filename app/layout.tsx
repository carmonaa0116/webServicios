import type { Metadata, Viewport } from "next";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import { BannerBeta } from "@/components/BannerBeta";
import { marca } from "@/lib/config/marca";
import "./globals.css";

// Solo los pesos usados (sección 9): títulos 600–800, texto 400–600.
const titulos = Plus_Jakarta_Sans({
  variable: "--fuente-titulos",
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  display: "swap",
});

const texto = Inter({
  variable: "--fuente-texto",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: {
    default: `${marca.nombre} · ${marca.lema}`,
    template: `%s · ${marca.nombre}`,
  },
  description: `Encuentra fontaneros, electricistas y más profesionales del hogar en ${marca.ciudad}. Pide presupuesto, chatea y paga dentro de ${marca.nombre}.`,
  applicationName: marca.nombre,
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#0f5e63" },
    { media: "(prefers-color-scheme: dark)", color: "#141210" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es-ES" className={`${titulos.variable} ${texto.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <a
          href="#contenido"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-control focus:bg-superficie focus:px-4 focus:py-3"
        >
          Saltar al contenido
        </a>
        <BannerBeta />
        {children}
      </body>
    </html>
  );
}

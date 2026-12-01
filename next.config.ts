import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";
import { exigirConfiguracionValida } from "./lib/config/comprobaciones-build.mjs";

// Falla el build con una configuración peligrosa (pagos simulados en producción sin beta
// cerrada, modo demo en producción, Sentry fuera de la UE…). Ver lib/config/comprobaciones-build.mjs.
exigirConfiguracionValida(process.env);

function patronesSupabaseStorage(): NonNullable<NextConfig["images"]>["remotePatterns"] {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) return [];
  const { protocol, hostname, port } = new URL(url);
  return [
    {
      protocol: protocol.replace(":", "") as "http" | "https",
      hostname,
      port,
      pathname: "/storage/v1/object/public/**",
    },
  ];
}

const nextConfig: NextConfig = {
  // Sin cacheComponents: una CSP con nonce (rutas privadas) es incompatible con el
  // prerenderizado parcial. Las páginas públicas usan generación estática e ISR clásicas.
  poweredByHeader: false,
  reactStrictMode: true,
  images: {
    // Solo imágenes de Supabase Storage (sección 9).
    remotePatterns: patronesSupabaseStorage(),
    formats: ["image/avif", "image/webp"],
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

export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  // Los source maps se suben solo si hay token; después se borran del build para no servirlos.
  sourcemaps: {
    disable: !process.env.SENTRY_AUTH_TOKEN,
    deleteSourcemapsAfterUpload: true,
  },
  silent: !process.env.CI,
  telemetry: false,
});

// Cabeceras HTTP de seguridad (sección 12.6) y CSP.
//
// Estrategia de CSP (decisión documentada en el README):
// - Rutas privadas (PREFIJOS_PRIVADOS): CSP con nonce por petición y 'strict-dynamic'.
//   Esas páginas se renderizan siempre de forma dinámica (leen la sesión), así que Next.js
//   aplica el nonce automáticamente a sus scripts.
// - Páginas públicas (home, secciones, perfiles…): se generan de forma estática o con ISR,
//   así que no puede haber nonce por petición. Next.js incrusta en el HTML scripts en línea
//   con la carga de React Server Components, cuyo contenido cambia por página y por build,
//   así que tampoco se pueden listar con hashes. Por eso usan 'unsafe-inline' en script-src,
//   con todo lo demás restringido (object-src 'none', base-uri 'none', frame-ancestors 'none',
//   orígenes cerrados) y sabiendo que ningún texto de usuario se renderiza como HTML.

export const PREFIJOS_PRIVADOS = [
  "/admin",
  "/pro",
  "/perfil",
  "/chat",
  "/mis-trabajos",
  "/trabajo",
  "/solicitud",
  "/bienvenida",
  "/auth",
  "/login",
  "/registro",
  "/verifica-tu-email",
  "/recuperar",
  "/nueva-contrasena",
] as const;

export function esRutaPrivada(pathname: string): boolean {
  return PREFIJOS_PRIVADOS.some(
    (prefijo) => pathname === prefijo || pathname.startsWith(`${prefijo}/`),
  );
}

export type OpcionesCsp = {
  /** Nonce de la petición; si falta, se genera la CSP de las páginas públicas. */
  nonce?: string;
  /** URL del proyecto de Supabase (https://xxx.supabase.co o http://127.0.0.1:54321 en local). */
  supabaseUrl?: string;
  desarrollo: boolean;
};

const TURNSTILE = "https://challenges.cloudflare.com";
const SENTRY_UE = "https://*.ingest.de.sentry.io";

function origenesSupabase(supabaseUrl: string | undefined): {
  http: string[];
  ws: string[];
} {
  if (!supabaseUrl) return { http: [], ws: [] };
  try {
    const url = new URL(supabaseUrl);
    const wsProto = url.protocol === "https:" ? "wss:" : "ws:";
    return { http: [url.origin], ws: [`${wsProto}//${url.host}`] };
  } catch {
    return { http: [], ws: [] };
  }
}

export function construirCsp({ nonce, supabaseUrl, desarrollo }: OpcionesCsp): string {
  const supabase = origenesSupabase(supabaseUrl);
  // En desarrollo, React necesita eval para reconstruir las trazas del servidor.
  const evalDev = desarrollo ? ["'unsafe-eval'"] : [];

  const scriptSrc = nonce
    ? ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", TURNSTILE, ...evalDev]
    : ["'self'", "'unsafe-inline'", TURNSTILE, ...evalDev];

  // React y Next.js aplican estilos en línea (atributos style); se permiten estilos en línea
  // pero no scripts. Los estilos no pueden ejecutar código.
  const styleSrc = ["'self'", "'unsafe-inline'"];

  const directivas: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": scriptSrc,
    "style-src": styleSrc,
    "img-src": ["'self'", "data:", "blob:", ...supabase.http],
    "font-src": ["'self'"],
    "connect-src": [
      "'self'",
      ...supabase.http,
      ...supabase.ws,
      SENTRY_UE,
      TURNSTILE,
      // Recarga en caliente de next dev.
      ...(desarrollo ? ["ws:"] : []),
    ],
    "frame-src": [TURNSTILE],
    "worker-src": ["'self'", "blob:"],
    "manifest-src": ["'self'"],
    "object-src": ["'none'"],
    "base-uri": ["'none'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };

  const partes = Object.entries(directivas).map(
    ([directiva, valores]) => `${directiva} ${valores.join(" ")}`,
  );
  if (!desarrollo) partes.push("upgrade-insecure-requests");
  return partes.join("; ");
}

export type OpcionesCabeceras = OpcionesCsp & {
  /** Previews de Vercel y modo demo: no se indexan (sección 11.3). */
  noIndexar: boolean;
};

export function cabecerasDeSeguridad(opciones: OpcionesCabeceras): Record<string, string> {
  const cabeceras: Record<string, string> = {
    "Content-Security-Policy": construirCsp(opciones),
    "Strict-Transport-Security": "max-age=63072000; includeSubDomains",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy":
      "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()",
    "X-Frame-Options": "DENY",
    "Cross-Origin-Opener-Policy": "same-origin",
  };
  if (opciones.noIndexar) cabeceras["X-Robots-Tag"] = "noindex, nofollow";
  return cabeceras;
}

/** Nonce aleatorio de 128 bits en base64. */
export function generarNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binario = "";
  for (const byte of bytes) binario += String.fromCharCode(byte);
  return btoa(binario);
}

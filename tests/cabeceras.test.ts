import { describe, expect, it } from "vitest";
import {
  cabecerasDeSeguridad,
  construirCsp,
  esRutaPrivada,
  generarNonce,
} from "@/lib/seguridad/cabeceras";

const SUPABASE = "https://abcdefgh.supabase.co";

function directiva(csp: string, nombre: string): string {
  return csp.split("; ").find((d) => d.startsWith(`${nombre} `)) ?? "";
}

describe("CSP", () => {
  it("las rutas privadas usan nonce y strict-dynamic, sin unsafe-inline en scripts", () => {
    const csp = construirCsp({ nonce: "abc123", supabaseUrl: SUPABASE, desarrollo: false });
    const scripts = directiva(csp, "script-src");
    expect(scripts).toContain("'nonce-abc123'");
    expect(scripts).toContain("'strict-dynamic'");
    expect(scripts).not.toContain("'unsafe-inline'");
    expect(scripts).not.toContain("'unsafe-eval'");
  });

  it("incluye las directivas exigidas por la sección 12.6", () => {
    const csp = construirCsp({ supabaseUrl: SUPABASE, desarrollo: false });
    expect(directiva(csp, "default-src")).toBe("default-src 'self'");
    expect(directiva(csp, "object-src")).toBe("object-src 'none'");
    expect(directiva(csp, "base-uri")).toBe("base-uri 'none'");
    expect(directiva(csp, "frame-ancestors")).toBe("frame-ancestors 'none'");
    expect(directiva(csp, "frame-src")).toBe("frame-src https://challenges.cloudflare.com");
    expect(csp).toContain("upgrade-insecure-requests");
  });

  it("limita connect-src a Supabase (https y wss), Sentry UE y Turnstile", () => {
    const connect = directiva(construirCsp({ supabaseUrl: SUPABASE, desarrollo: false }), "connect-src");
    expect(connect).toContain("https://abcdefgh.supabase.co");
    expect(connect).toContain("wss://abcdefgh.supabase.co");
    expect(connect).toContain("https://*.ingest.de.sentry.io");
    expect(connect).toContain("https://challenges.cloudflare.com");
    expect(connect).not.toMatch(/(^|\s)(\*|https:|ws:)(\s|$)/);
  });

  it("solo añade unsafe-eval y ws: en desarrollo", () => {
    const csp = construirCsp({ nonce: "n", supabaseUrl: "http://127.0.0.1:54321", desarrollo: true });
    expect(directiva(csp, "script-src")).toContain("'unsafe-eval'");
    expect(directiva(csp, "connect-src")).toContain("ws://127.0.0.1:54321");
    expect(csp).not.toContain("upgrade-insecure-requests");
  });

  it("ignora una URL de Supabase no válida", () => {
    expect(() => construirCsp({ supabaseUrl: "no es una url", desarrollo: false })).not.toThrow();
  });
});

describe("cabeceras de seguridad", () => {
  const cabeceras = cabecerasDeSeguridad({ supabaseUrl: SUPABASE, desarrollo: false, noIndexar: false });

  it("incluye HSTS, nosniff, Referrer-Policy y Permissions-Policy", () => {
    expect(cabeceras["Strict-Transport-Security"]).toBe("max-age=63072000; includeSubDomains");
    expect(cabeceras["X-Content-Type-Options"]).toBe("nosniff");
    expect(cabeceras["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(cabeceras["Permissions-Policy"]).toContain("camera=()");
    expect(cabeceras["Permissions-Policy"]).toContain("microphone=()");
    expect(cabeceras["Permissions-Policy"]).toContain("geolocation=()");
    expect(cabeceras["X-Robots-Tag"]).toBeUndefined();
  });

  it("añade noindex en previews y modo demo", () => {
    const preview = cabecerasDeSeguridad({ desarrollo: false, noIndexar: true });
    expect(preview["X-Robots-Tag"]).toBe("noindex, nofollow");
  });
});

describe("rutas privadas y nonce", () => {
  it("reconoce los prefijos privados sin confundir rutas parecidas", () => {
    expect(esRutaPrivada("/admin")).toBe(true);
    expect(esRutaPrivada("/pro/panel")).toBe(true);
    expect(esRutaPrivada("/profesional/juan-m")).toBe(false);
    expect(esRutaPrivada("/")).toBe(false);
    expect(esRutaPrivada("/trabajos-de-ejemplo")).toBe(false);
  });

  it("genera nonces distintos de 128 bits", () => {
    const a = generarNonce();
    const b = generarNonce();
    expect(a).not.toBe(b);
    expect(Buffer.from(a, "base64")).toHaveLength(16);
  });
});

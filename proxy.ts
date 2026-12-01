import { NextResponse, type NextRequest } from "next/server";
import {
  cabecerasDeSeguridad,
  esRutaPrivada,
  generarNonce,
} from "@/lib/seguridad/cabeceras";

// Fase 1a: cabeceras de seguridad en todas las respuestas.
// En la fase 2 se añade aquí la protección de rutas privadas por rol, email confirmado,
// consentimiento de avisos y MFA (las Server Actions repiten esas comprobaciones).

export function proxy(request: NextRequest) {
  const privada = esRutaPrivada(request.nextUrl.pathname);
  const nonce = privada ? generarNonce() : undefined;

  const cabeceras = cabecerasDeSeguridad({
    nonce,
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    desarrollo: process.env.NODE_ENV === "development",
    noIndexar:
      process.env.VERCEL_ENV === "preview" ||
      process.env.NEXT_PUBLIC_DEMO_MODE === "true",
  });

  // Next.js lee el nonce de la CSP de la petición y lo aplica a sus scripts.
  const cabecerasPeticion = new Headers(request.headers);
  if (nonce) {
    cabecerasPeticion.set("x-nonce", nonce);
    cabecerasPeticion.set("Content-Security-Policy", cabeceras["Content-Security-Policy"]);
  }

  const respuesta = NextResponse.next({ request: { headers: cabecerasPeticion } });
  for (const [nombre, valor] of Object.entries(cabeceras)) {
    respuesta.headers.set(nombre, valor);
  }
  return respuesta;
}

export const config = {
  matcher: [
    // Todo salvo los recursos estáticos con hash del build y la optimización de imágenes.
    "/((?!_next/static|_next/image).*)",
  ],
};

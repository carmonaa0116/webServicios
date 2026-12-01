import "server-only";

import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { envPublico } from "@/lib/env";

/**
 * Cliente de Supabase para Server Components, Server Actions y Route Handlers, con la sesión
 * del usuario en cookies (HttpOnly, Secure y SameSite=Lax, gestionadas por @supabase/ssr).
 * La identidad se comprueba siempre con getClaims() o getUser(), nunca solo con getSession().
 */
export async function crearClienteServidor() {
  const env = envPublico();
  const almacen = await cookies();

  return createServerClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll() {
        return almacen.getAll();
      },
      setAll(cookiesAEscribir) {
        try {
          for (const { name, value, options } of cookiesAEscribir) {
            almacen.set(name, value, options);
          }
        } catch {
          // Desde un Server Component no se pueden escribir cookies; la sesión la renueva proxy.ts
          // (fase 2) en la siguiente petición.
        }
      },
    },
  });
}

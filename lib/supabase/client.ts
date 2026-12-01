"use client";

import { createBrowserClient } from "@supabase/ssr";
import { envPublico } from "@/lib/env";

/** Cliente de Supabase para el navegador, con la publishable key (nunca la secret key). */
export function crearClienteNavegador() {
  const env = envPublico();
  return createBrowserClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
}

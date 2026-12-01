import { z } from "zod";

// Variables públicas (se incrustan en el navegador): nunca un secreto (sección 12.7).
// Se leen una a una porque Next.js solo sustituye las referencias literales a process.env.NEXT_PUBLIC_*.
const esquemaPublico = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z
    .string()
    .startsWith("sb_publishable_", "La clave pública de Supabase debe ser la nueva publishable key."),
});

export type EnvPublico = z.infer<typeof esquemaPublico>;

/** Lanza un error si faltan las variables públicas de Supabase. */
export function envPublico(): EnvPublico {
  return esquemaPublico.parse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  });
}

/** Proveedor de pagos activo (sección 0). Solo "simulado" hasta la fase 9. */
export function proveedorDePagos(): "simulado" | "stripe" {
  return process.env.PAGOS_PROVEEDOR === "stripe" ? "stripe" : "simulado";
}

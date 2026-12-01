import { comprobarBaseDeDatos } from "@/lib/server/salud";

// Para el monitor de disponibilidad (sección 12.6): 200 si la base de datos contesta,
// 503 si no. Sin versiones, trazas ni detalles internos.
export const dynamic = "force-dynamic";

export async function GET() {
  const { ok } = await comprobarBaseDeDatos({
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    publishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    fetch,
  });

  return Response.json(
    { estado: ok ? "ok" : "error" },
    {
      status: ok ? 200 : 503,
      headers: { "Cache-Control": "no-store" },
    },
  );
}

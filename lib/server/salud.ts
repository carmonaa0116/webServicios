import "server-only";

export type ResultadoSalud = { ok: boolean };

type Dependencias = {
  supabaseUrl: string | undefined;
  publishableKey: string | undefined;
  fetch: typeof fetch;
  timeoutMs?: number;
};

/**
 * Comprueba que la base de datos contesta llamando a la función `public.salud()`
 * (migración de la fase 1b), que solo devuelve `true`. No expone versiones ni detalles:
 * cualquier fallo (configuración ausente, red, timeout, error de Postgres) es simplemente "no".
 */
export async function comprobarBaseDeDatos({
  supabaseUrl,
  publishableKey,
  fetch: fetchImpl,
  timeoutMs = 3000,
}: Dependencias): Promise<ResultadoSalud> {
  if (!supabaseUrl || !publishableKey) return { ok: false };

  try {
    const respuesta = await fetchImpl(new URL("/rest/v1/rpc/salud", supabaseUrl), {
      method: "POST",
      headers: {
        apikey: publishableKey,
        "Content-Type": "application/json",
      },
      body: "{}",
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!respuesta.ok) return { ok: false };
    const cuerpo: unknown = await respuesta.json();
    return { ok: cuerpo === true };
  } catch {
    return { ok: false };
  }
}

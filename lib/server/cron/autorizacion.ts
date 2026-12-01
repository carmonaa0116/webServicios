import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Comprueba la cabecera `Authorization: Bearer <CRON_SECRET>` en tiempo constante.
 * Sin CRON_SECRET configurado (o con uno demasiado corto) no se autoriza nada.
 */
export function cronAutorizado(
  cabeceraAuthorization: string | null,
  secreto: string | undefined,
): boolean {
  if (!secreto || secreto.length < 32 || !cabeceraAuthorization) return false;

  const prefijo = "Bearer ";
  if (!cabeceraAuthorization.startsWith(prefijo)) return false;
  const recibido = cabeceraAuthorization.slice(prefijo.length);

  // Se comparan los resúmenes SHA-256 para que la longitud no filtre información.
  const a = createHash("sha256").update(recibido).digest();
  const b = createHash("sha256").update(secreto).digest();
  return timingSafeEqual(a, b);
}

// Limpieza de datos personales antes de enviar eventos a Sentry (sección 0):
// además de sendDefaultPii: false, se quitan usuario, cookies y cabeceras sensibles, y se
// sustituyen emails y teléfonos en cualquier texto del evento.

// Expresiones sin cuantificadores anidados no acotados (sin riesgo de ReDoS).
const EMAIL = /[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,253}\.[A-Za-z]{2,24}/g;
const TELEFONO = /(?:\+34[\s.-]?)?[6789](?:[\s.-]?\d){8}\b/g;
const CABECERAS_SENSIBLES = new Set(["authorization", "cookie", "set-cookie", "x-forwarded-for", "x-real-ip"]);
const PROFUNDIDAD_MAXIMA = 12;

export function limpiarTexto(texto: string): string {
  return texto.replace(EMAIL, "[email]").replace(TELEFONO, "[teléfono]");
}

function limpiarValor(valor: unknown, profundidad: number): unknown {
  if (typeof valor === "string") return limpiarTexto(valor);
  if (profundidad >= PROFUNDIDAD_MAXIMA || valor === null || typeof valor !== "object") return valor;
  if (Array.isArray(valor)) return valor.map((v) => limpiarValor(v, profundidad + 1));

  const resultado: Record<string, unknown> = {};
  for (const [clave, v] of Object.entries(valor)) {
    if (CABECERAS_SENSIBLES.has(clave.toLowerCase())) continue;
    resultado[clave] = limpiarValor(v, profundidad + 1);
  }
  return resultado;
}

type EventoMinimo = {
  user?: unknown;
  request?: { cookies?: unknown; query_string?: unknown; data?: unknown };
};

/**
 * Devuelve una copia del evento (o de la miga de pan) sin datos personales.
 * Sirve para beforeSend, beforeSendTransaction y beforeBreadcrumb.
 */
export function limpiarEvento<T extends object>(evento: T): T {
  const copia = limpiarValor(evento, 0) as T & EventoMinimo;
  delete copia.user;
  if (copia.request && typeof copia.request === "object") {
    delete copia.request.cookies;
    delete copia.request.query_string;
    delete copia.request.data;
  }
  return copia;
}

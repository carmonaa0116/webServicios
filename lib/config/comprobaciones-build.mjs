// Comprobaciones que hacen fallar el build si la configuración del entorno es peligrosa.
// Es JavaScript (no TypeScript) para poder usarlo desde next.config.ts y desde
// scripts/comprobar-build.mjs sin compilar nada.

const PROVEEDORES_PAGO = ["simulado", "stripe"];

/**
 * Devuelve la lista de errores de configuración. Una lista vacía significa que se puede construir.
 * @param {Record<string, string | undefined>} env
 * @returns {string[]}
 */
export function erroresDeConfiguracion(env) {
  const errores = [];
  const esProduccion = env.VERCEL_ENV === "production";
  const proveedor = env.PAGOS_PROVEEDOR ?? "simulado";

  if (!PROVEEDORES_PAGO.includes(proveedor)) {
    errores.push(
      `PAGOS_PROVEEDOR="${proveedor}" no es válido. Usa "simulado" o "stripe".`,
    );
  }

  // Stripe Connect llega en la fase 9; hasta entonces no hay implementación que elegir.
  if (proveedor === "stripe") {
    errores.push(
      'PAGOS_PROVEEDOR="stripe" todavía no está implementado (fase 9). Usa "simulado".',
    );
  }

  // Sección 0: con pagos simulados la web no se abre al público.
  if (esProduccion && proveedor === "simulado" && env.BETA_CERRADA !== "true") {
    errores.push(
      'En producción con PAGOS_PROVEEDOR="simulado" hace falta BETA_CERRADA="true": con pagos simulados la web no se puede abrir al público.',
    );
  }

  // Sección 14.4: el modo demo nunca se puede activar en producción.
  if (esProduccion && env.NEXT_PUBLIC_DEMO_MODE === "true") {
    errores.push(
      'NEXT_PUBLIC_DEMO_MODE="true" no está permitido en producción.',
    );
  }

  // Sección 0: Sentry con la región de datos de la UE.
  if (env.SENTRY_DSN || env.NEXT_PUBLIC_SENTRY_DSN) {
    for (const dsn of [env.SENTRY_DSN, env.NEXT_PUBLIC_SENTRY_DSN]) {
      if (dsn && !esDsnDeLaUE(dsn)) {
        errores.push(
          "El DSN de Sentry no es de la región de la UE (su host debe terminar en .de.sentry.io).",
        );
        break;
      }
    }
  }

  return errores;
}

/**
 * @param {string} dsn
 * @returns {boolean}
 */
export function esDsnDeLaUE(dsn) {
  try {
    return new URL(dsn).hostname.endsWith(".de.sentry.io");
  } catch {
    return false;
  }
}

/**
 * Lanza un error con todos los problemas si la configuración no es válida.
 * @param {Record<string, string | undefined>} env
 */
export function exigirConfiguracionValida(env) {
  const errores = erroresDeConfiguracion(env);
  if (errores.length > 0) {
    throw new Error(
      `Configuración no válida para el build:\n- ${errores.join("\n- ")}`,
    );
  }
}

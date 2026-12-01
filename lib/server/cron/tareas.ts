import "server-only";

/**
 * Una tarea del cron (Anexo A.9). Debe ser idempotente: se ejecuta cada hora en producción
 * y una vez al día en el plan Hobby, y dos ejecuciones no pueden pisarse
 * (las funciones de la base de datos usan FOR UPDATE SKIP LOCKED).
 */
export type TareaCron = {
  nombre: string;
  ejecutar: () => Promise<void>;
};

export type ResultadoTarea = { nombre: string; ok: boolean };

/**
 * Registro ordenado de tareas. Cada fase añade aquí las suyas
 * (confirmaciones automáticas, recordatorios, procesador de pagos, purgas…).
 */
export const TAREAS_CRON: readonly TareaCron[] = [];

/**
 * Ejecuta las tareas en orden. Un fallo en una tarea no impide las siguientes;
 * el error se entrega a `alFallar` (Sentry) y el resultado solo dice si fue bien o no.
 */
export async function ejecutarTareas(
  tareas: readonly TareaCron[],
  alFallar: (nombre: string, error: unknown) => void,
): Promise<ResultadoTarea[]> {
  const resultados: ResultadoTarea[] = [];
  for (const tarea of tareas) {
    try {
      await tarea.ejecutar();
      resultados.push({ nombre: tarea.nombre, ok: true });
    } catch (error) {
      alFallar(tarea.nombre, error);
      resultados.push({ nombre: tarea.nombre, ok: false });
    }
  }
  return resultados;
}

import * as Sentry from "@sentry/nextjs";
import { cronAutorizado } from "@/lib/server/cron/autorizacion";
import { ejecutarTareas, TAREAS_CRON } from "@/lib/server/cron/tareas";

// Llamado por Vercel Cron (GET, en producción) y por la GitHub Action de staging (POST).
// Protegido con CRON_SECRET y vigilado por un Cron Monitor de Sentry, que avisa si una
// ejecución no llega o falla.
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const MONITOR = "cron-tareas";

async function manejar(request: Request): Promise<Response> {
  if (!cronAutorizado(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return Response.json({ error: "No autorizado" }, { status: 401 });
  }

  const resultados = await Sentry.withMonitor(
    MONITOR,
    async () => {
      const r = await ejecutarTareas(TAREAS_CRON, (nombre, error) => {
        Sentry.captureException(error, { tags: { tarea_cron: nombre } });
      });
      // Si alguna tarea falla, el check-in del monitor se marca como fallido.
      if (r.some((t) => !t.ok)) throw new Error("Alguna tarea del cron ha fallado");
      return r;
    },
    {
      // Producción: cada hora (Vercel Pro). En Hobby y en staging es una vez al día o según la Action.
      schedule: { type: "crontab", value: "0 * * * *" },
      checkinMargin: 30,
      maxRuntime: 10,
      timezone: "Etc/UTC",
    },
  ).catch(() => null);

  if (!resultados) {
    return Response.json({ ok: false }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
  return Response.json(
    { ok: true, tareas: resultados.length },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export const GET = manejar;
export const POST = manejar;

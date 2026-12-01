import type * as Sentry from "@sentry/nextjs";
import { limpiarEvento } from "@/lib/sentry/limpiar";

type OpcionesSentry = NonNullable<Parameters<typeof Sentry.init>[0]>;

// Opciones comunes de Sentry para cliente, servidor y edge (sección 0: sin datos personales).
//
// La especificación pide `sendDefaultPii: false`. En @sentry/nextjs v11 esa opción ya no existe:
// la sustituye `dataCollection`, cuyos valores por defecto recogen usuario, cookies, cabeceras,
// cuerpos de peticiones, parámetros de consultas y variables locales. Aquí se desactiva todo,
// y además limpiarEvento() quita emails y teléfonos de cualquier texto que quede.
export const opcionesComunesSentry: OpcionesSentry = {
  sendClientReports: false,
  tracesSampleRate: 0.1,
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: { request: { allow: ["user-agent", "content-type"] }, response: false },
    httpBodies: [],
    urlQueryParams: false,
    graphQL: { document: false, variables: false },
    genAI: { inputs: false, outputs: false },
    mcp: { inputs: false, outputs: false },
    databaseQueryData: false,
    queues: false,
    stackFrameVariables: false,
  },
  beforeSend: (evento) => limpiarEvento(evento),
  beforeSendTransaction: (evento) => limpiarEvento(evento),
  beforeBreadcrumb: (miga) => limpiarEvento(miga),
};

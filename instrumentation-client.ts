import * as Sentry from "@sentry/nextjs";
import { opcionesComunesSentry } from "@/lib/sentry/opciones";

// El DSN es público por diseño (solo permite enviar eventos). Sin él, no se envía nada.
Sentry.init({
  ...opcionesComunesSentry,
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  environment: process.env.NEXT_PUBLIC_VERCEL_ENV ?? process.env.NODE_ENV,
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;

import * as Sentry from "@sentry/nextjs";
import { opcionesComunesSentry } from "@/lib/sentry/opciones";

// Sin SENTRY_DSN, Sentry no envía nada (desarrollo local y CI).
Sentry.init({
  ...opcionesComunesSentry,
  dsn: process.env.SENTRY_DSN,
  environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV,
});

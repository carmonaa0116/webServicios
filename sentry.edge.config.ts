import * as Sentry from "@sentry/nextjs";
import { opcionesComunesSentry } from "@/lib/sentry/opciones";

Sentry.init({
  ...opcionesComunesSentry,
  dsn: process.env.SENTRY_DSN,
  environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV,
});

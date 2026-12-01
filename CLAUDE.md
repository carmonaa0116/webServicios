# CLAUDE.md: reglas del proyecto webServicios

La especificación completa está en `docs/SPEC.md`. El modelo de datos vinculante es `docs/modelo-datos.md` (v2, aprobado en la fase 0), que sustituye al Anexo A de la especificación; los motivos de cada cambio están en `docs/fase-0-revision-modelo.md`. Léelos antes de cada fase. Estas reglas se aplican siempre y tienen prioridad si algo parece contradecirlas.

## Entorno

- **Marca:** webServicios, nombre provisional. Siempre desde `lib/config/marca.ts`, nunca escrito a mano en componentes, emails ni textos.
- **Carpeta:** `C:\dev\webServicios` (Windows). No crees ni modifiques nada fuera de ella. Comandos para PowerShell y scripts multiplataforma.
- **GitHub:** https://github.com/carmonaa0116/webServicios. Una rama por fase con pull request a `main`; nunca `push --force` a `main` ni a `staging`.
- **Supabase (staging):** proyecto `zcvdjqvafrctgfapcjmb`. Se desarrolla contra Supabase local (Docker); al remoto solo se suben migraciones al cerrar una fase en verde y avisándome antes.
- **Vercel:** todavía no existe. No lo crees, no ejecutes `vercel` ni `vercel link` y no configures integraciones hasta la sección 16 de la especificación y con mi visto bueno.
- **Secretos:** me los pides; van en `.env.local` o en los secretos de GitHub, nunca en el código, en `docs/`, en los commits ni en los logs.

## Forma de trabajar

- Trabaja **por fases** (sección 15 de la especificación) y en orden. No empieces una fase sin que yo escriba "continúa".
- Al cerrar cada fase, ejecuta `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`, `pnpm audit --prod` y `pnpm check:secrets`, más los tests de la fase. Corrige lo que falle y enséñame el resultado.
- Termina cada fase con un resumen: qué se ha hecho, qué tests pasan, qué queda pendiente y qué riesgos de seguridad o de datos has visto.
- Nada de funciones a medias ni comentarios tipo "implementar aquí".
- Si algo de la especificación es ambiguo o choca con la documentación actual de una librería, dímelo y propón una opción; no lo cambies en silencio.
- Antes de añadir una dependencia, justifícala.

## Seguridad (no negociable)

- **RLS activada en todas las tablas** de los esquemas expuestos. Prohibido desactivarla o usar la secret key (`service_role`) para resolver un error de permisos: se corrige la política y se explica.
- La secret key de Supabase (`sb_secret_…`) solo en módulos con `import "server-only"` y solo en los cinco usos de la sección 12.2: el cron, el webhook de Resend, las tareas de admin, el despachador de la `email_outbox` y el procesador de pagos (más el webhook de Stripe en la fase 9). Ninguna variable `NEXT_PUBLIC_` contiene un secreto.
- Las RPC que puede llamar `anon` y que escriben exigen la firma HMAC del servidor (`SERVER_RPC_SECRET`), verificada en Postgres.
- Toda regla de negocio, permiso, cálculo de importes y transición de estado vive **también en Postgres** (funciones, triggers, restricciones). Las Server Actions son una capa más, nunca la única. El navegador es un cliente hostil.
- Importes en céntimos (`bigint`). Los totales los calcula la base de datos.
- Todo texto de usuario pasa por el filtro de contacto y se renderiza como texto, nunca como HTML.
- Migraciones solo hacia delante y compatibles con la versión anterior del código. Nunca edites una migración aplicada.
- Nunca se cargan datos reales en staging ni se ejecuta la semilla contra producción.

## Stack

- Next.js 16+ (App Router) con `proxy.ts` (no `middleware.ts`), TypeScript estricto, Tailwind, pnpm.
- Supabase con las claves nuevas (publishable y secret) y región UE. En el servidor, la identidad se comprueba con `getClaims()` o `getUser()`, no solo con `getSession()`.
- Pagos detrás de `PaymentProvider`; con `PAGOS_PROVEEDOR=simulado` solo hay beta cerrada.

## Estilo

- Textos de la interfaz en español de España, tono cercano (tú), sin jerga.
- Fechas y moneda con `Intl` en `es-ES` y zona horaria `Europe/Madrid`; en la base de datos, todo en UTC.
- Accesibilidad WCAG 2.1 AA y mobile first (375 px).

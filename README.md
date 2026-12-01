# webServicios

Marketplace de servicios del hogar para Ciudad Real, Miguelturra y Poblete. El nombre es provisional y se define solo en `lib/config/marca.ts`.

- Especificación: [`docs/SPEC.md`](docs/SPEC.md)
- Modelo de datos vinculante (v2): [`docs/modelo-datos.md`](docs/modelo-datos.md) · motivos de los cambios: [`docs/fase-0-revision-modelo.md`](docs/fase-0-revision-modelo.md)
- Reglas de trabajo: [`CLAUDE.md`](CLAUDE.md)

> Este README crece con cada fase. La guía completa de despliegue, los costes y la checklist de lanzamiento llegan en la fase 8.

## Requisitos

- Node.js 22.12 o posterior y pnpm 10 (`npm install -g pnpm@10` si `corepack enable` pide permisos de administrador).
- Docker Desktop arrancado para Supabase local (a partir de la fase 1b).

## Primeros pasos (PowerShell)

```powershell
pnpm install
Copy-Item .env.example .env.local   # y rellena los valores
pnpm dev                            # http://localhost:3000
```

## Scripts

| Script | Qué hace |
|---|---|
| `pnpm dev` | Servidor de desarrollo |
| `pnpm build` | Comprueba la configuración del entorno (`scripts/comprobar-build.mjs`) y construye |
| `pnpm typecheck` | Genera los tipos de rutas y ejecuta `tsc` en modo estricto |
| `pnpm lint` | ESLint |
| `pnpm test` | Tests unitarios (Vitest) |
| `pnpm test:e2e` | Tests E2E (Playwright) contra el build: ejecuta antes `pnpm build` |
| `pnpm check:secrets` | Tras el build, busca secretos en `.next/static` y falla si encuentra alguno |
| `pnpm audit --prod` | Vulnerabilidades conocidas en las dependencias de producción |
| `pnpm generar:favicon` | Regenera `app/favicon.ico` a partir del icono provisional |

Al cerrar cada fase: `pnpm typecheck; pnpm lint; pnpm test; pnpm build; pnpm check:secrets; pnpm audit --prod; pnpm test:e2e`.

## El build se detiene si…

`lib/config/comprobaciones-build.mjs` (usado por `pnpm build` y por `next.config.ts`):

- `VERCEL_ENV=production` con `PAGOS_PROVEEDOR=simulado` y sin `BETA_CERRADA=true`: con pagos simulados la web no se abre al público;
- `VERCEL_ENV=production` con `NEXT_PUBLIC_DEMO_MODE=true`;
- `PAGOS_PROVEEDOR` no es `simulado` (Stripe llega en la fase 9);
- el DSN de Sentry no es de la región de la UE (`*.de.sentry.io`).

## Decisiones técnicas

### Cabeceras de seguridad y CSP

`proxy.ts` añade a todas las respuestas, incluidas las de la API, la CSP, `Strict-Transport-Security`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` (cámara, micrófono, geolocalización y pago desactivados), `X-Frame-Options` y `Cross-Origin-Opener-Policy`. En previews de Vercel y en el modo demo añade además `X-Robots-Tag: noindex`.

La CSP (`lib/seguridad/cabeceras.ts`) tiene dos variantes:

- **Rutas privadas** (`/admin`, `/pro`, `/perfil`, `/chat`, cuenta…): nonce nuevo en cada petición con `'strict-dynamic'`, sin `'unsafe-inline'` en los scripts. Esas páginas se renderizan siempre de forma dinámica.
- **Páginas públicas** (estáticas o ISR): no puede haber un nonce por petición, y los scripts en línea que Next.js genera con la carga de React Server Components cambian en cada página y en cada build, así que tampoco se pueden fijar con hashes. Por eso usan `'unsafe-inline'` en `script-src`. Todo lo demás está cerrado (`object-src 'none'`, `base-uri 'none'`, `frame-ancestors 'none'`, orígenes de `connect-src` limitados a Supabase, Sentry UE y Turnstile), y ningún texto de usuario se renderiza como HTML.

Por esa misma razón **`cacheComponents` está desactivado**: el prerenderizado parcial es incompatible con una CSP con nonce. Las páginas públicas usan generación estática e ISR clásicas, con `revalidateTag` y `revalidatePath`.

### Sentry sin datos personales

La especificación pide `sendDefaultPii: false`. En `@sentry/nextjs` v11 esa opción ya no existe: la sustituye `dataCollection`, que por defecto recoge usuario, cookies, cabeceras, cuerpos de peticiones y variables locales. `lib/sentry/opciones.ts` lo desactiva todo, y `lib/sentry/limpiar.ts` borra además emails y teléfonos de cualquier texto del evento. Sin `SENTRY_DSN` no se envía nada.

El cron (`/api/cron/tareas`) informa a un Cron Monitor de Sentry (`cron-tareas`) al empezar y al terminar.

### Cron

`vercel.json` programa `/api/cron/tareas` cada hora (necesita Vercel Pro). El endpoint exige `Authorization: Bearer $CRON_SECRET` (comparación en tiempo constante) y ejecuta en orden las tareas registradas en `lib/server/cron/tareas.ts`. Cada fase añade allí las suyas.

> Aviso para la sección 16: en el plan Hobby, Vercel no admite crons de más de una vez al día y puede rechazar el despliegue con esta programación. Antes de crear el proyecto de staging se comprobará y, si hace falta, se ajustará.

### `/api/salud`

Responde `200 {"estado":"ok"}` si la base de datos contesta (llama a `public.salud()`, que se crea en la fase 1b) y `503 {"estado":"error"}` en cualquier otro caso, sin versiones ni detalles.

### Dependencias

| Paquete | Motivo |
|---|---|
| `next`, `react`, `react-dom` | Stack obligatorio (sección 0) |
| `@supabase/supabase-js`, `@supabase/ssr` | Base de datos, autenticación y sesión en cookies |
| `@sentry/nextjs` | Monitorización de errores y Cron Monitors |
| `server-only` | Impide importar en el cliente los módulos con secretos |
| `zod` | Validación de entradas y de variables de entorno |
| `tailwindcss`, `@tailwindcss/turbopack` | Estilos con los tokens de la sección 9 |
| `vitest`, `@playwright/test` | Tests unitarios y E2E |
| `eslint`, `eslint-config-next`, `typescript`, `@types/*` | Calidad y tipos |

`pnpm-workspace.yaml` declara la lista blanca de paquetes que pueden ejecutar scripts de instalación (ahora mismo, ninguno).

## Integración continua

- `.github/workflows/ci.yml`: typecheck, lint, tests, build, `check:secrets`, `pnpm audit --prod --audit-level high` y E2E en cada pull request y en `main`. Acciones fijadas por SHA y `permissions: contents: read`.
- `.github/workflows/copia-seguridad.yml`: copia diaria de la base de datos de producción y de los buckets `documentos-pro` y `trabajos`, cifrada con `age` y subida a Cloudflare R2 con 30 días de retención, y prueba de restauración el día 1 de cada mes. Mientras falten los secretos (no hay producción) termina en verde con un aviso.
- `.github/dependabot.yml`: actualizaciones semanales de npm y de GitHub Actions.

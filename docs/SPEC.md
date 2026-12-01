Actúa como un diseñador de producto senior, un desarrollador full stack experto en React, Next.js y marketplaces de servicios locales (nivel Thumbtack, Airbnb o Doctoralia) y un revisor de seguridad de aplicaciones web. Quiero que diseñes y programes el **MVP funcional** de **webServicios**, una web de servicios del hogar que se lanza en **Ciudad Real (España)**. No es un prototipo estático: debe tener base de datos real, usuarios reales, emails reales y desplegarse en **Vercel**. El trabajo se hace **por fases, con tests al final de cada una** (sección 15). La seguridad, la protección de datos y la accesibilidad son requisitos, no extras: si una decisión de rapidez entra en conflicto con ellos, gana la seguridad y me lo explicas.

## Entorno del proyecto (léelo antes de empezar)

| | Valor |
|---|---|
| **Nombre de la marca** | **webServicios**, **provisional**. Defínelo en un único sitio (`lib/config/marca.ts`, con el nombre, el nombre corto, el email remitente y el dominio) y úsalo desde ahí en la interfaz, los metadatos, el manifest, las imágenes Open Graph, los emails, los textos legales y el logotipo provisional. Nunca lo escribas a mano en componentes, plantillas ni textos: cambiar de nombre tiene que ser editar un solo archivo (más la semilla y los textos legales, si los menciona). El prefijo de los códigos de ticket (`TK-`) y de recibo (`RC-`) no depende del nombre. |
| **Carpeta de trabajo** | `C:\dev\webServicios` (Windows). Todo el proyecto vive aquí; no crees ni modifiques archivos fuera de esta carpeta. |
| **Repositorio** | https://github.com/carmonaa0116/webServicios. Rama principal `main`; rama `staging` para la demo (sección 16). |
| **Supabase** | Proyecto `zcvdjqvafrctgfapcjmb` (https://supabase.com/dashboard/project/zcvdjqvafrctgfapcjmb). Es el proyecto de **staging**: desarrollo compartido, demo y pruebas. El de producción se crea antes del lanzamiento público. |
| **Vercel** | **Todavía no existe y no se toca.** No crees el proyecto, no ejecutes `vercel` ni `vercel link` y no configures integraciones hasta la sección 16, y solo con mi visto bueno. Mientras tanto, el código incluye `vercel.json` y las comprobaciones de `VERCEL_ENV`, pero todo se prueba en local y en GitHub Actions. |

**Reglas del entorno:**

- **Antes de crear nada:** comprueba si la carpeta y el repositorio ya tienen contenido. Si lo tienen, revísalo y no sobrescribas nada sin preguntarme. Si la carpeta está vacía, clona en ella el repositorio.
- **Windows:**
  - Dame los comandos para PowerShell (o dime cuándo un script necesita Git Bash).
  - Los scripts de `package.json` deben ser multiplataforma: nada de `rm -rf` ni `export VAR=`; usa Node, `rimraf` o `cross-env`.
  - Añade `.gitattributes` con `* text=auto eol=lf`.
  - Supabase local (`supabase start`) necesita Docker Desktop. Comprueba que está instalado y en marcha antes de la fase 1b; si no lo está, dime cómo instalarlo.
  - La CI de GitHub Actions corre en Ubuntu.
- **Git:**
  - Una rama por fase (`fase-0`, `fase-1a`…) con pull request a `main`, que se fusiona cuando la fase está en verde y yo escribo "continúa".
  - Commits pequeños con mensajes en español.
  - Nunca `push --force` a `main` ni a `staging`.
- **Supabase remoto:**
  - Enlázalo con `supabase link --project-ref zcvdjqvafrctgfapcjmb`. La contraseña de la base de datos la escribo yo en el terminal y no se guarda en ningún archivo.
  - Antes de la primera migración, comprueba con `supabase projects list` que la región del proyecto es de la UE (por ejemplo, Frankfurt). Si no lo es, para y dímelo, porque habría que crear otro proyecto.
  - Se desarrolla y se prueba contra Supabase local. Las migraciones se aplican al proyecto remoto (`supabase db push`) solo al cerrar una fase con todo en verde, avisándome antes. La semilla de ejemplo solo se carga en este proyecto de staging.
- **Secretos:** las claves (publishable y secret de Supabase, contraseña de la base de datos, Resend, Turnstile, Sentry…) me las pides cuando hagan falta. Van en `.env.local` (ignorado por Git) y, para la CI, en los secretos de GitHub. Nunca en el código, en `docs/`, en los mensajes de commit ni en los logs.

## 0. Stack obligatorio

- **Framework:** Next.js 16 o posterior (App Router, última versión estable) con **React** y **TypeScript** en modo estricto. La interceptación de peticiones va en **`proxy.ts`** (desde Next.js 16, `middleware.ts` está obsoleto y se ha renombrado a `proxy.ts`). Gestor de paquetes: pnpm, con el lockfile commiteado y con una lista blanca de los paquetes que pueden ejecutar scripts de instalación (`pnpm.onlyBuiltDependencies`).
- **Estilos:** Tailwind CSS, con los tokens de diseño de la sección 9 definidos como variables CSS y expuestos en Tailwind. Componentes propios (puedes basarte en shadcn/ui si acelera, adaptándolo al sistema visual).
- **Base de datos, autenticación, archivos y tiempo real:** **Supabase** (Postgres), conectado a Vercel mediante la integración oficial del Vercel Marketplace, que crea las variables de entorno automáticamente.
  - **Región de la Unión Europea** tanto en Supabase como en las funciones de Vercel (por ejemplo `fra1`), por latencia y para minimizar las transferencias internacionales de datos (Vercel, Resend, Cloudflare y Sentry son empresas de EE. UU.; ver sección 13).
  - **Dos proyectos de Supabase separados:** uno de producción y otro de staging, al que apuntan las *preview deployments* y el desarrollo compartido. Las previews nunca tocan datos reales.
  - Postgres para todos los datos, con **Row Level Security (RLS)** activada en todas las tablas. El diseño del modelo de datos y sus reglas están en la sección 12.
  - **Supabase Auth** con dos métodos: email y contraseña **con confirmación obligatoria del email**, e **inicio de sesión con Google** (OAuth). Protección anti-bots con la integración de CAPTCHA de Supabase Auth usando **Cloudflare Turnstile**. Detalle en la sección 6.
  - Supabase Storage para fotos de solicitudes, galería, certificados y fotos del trabajo terminado.
  - Supabase Realtime (Broadcast en canales privados) para el chat, el indicador "escribiendo…" y las notificaciones dentro de la web.
- **Emails:** **Resend** (con la región de envío de la UE si la cuenta la ofrece) como proveedor de envío y **React Email** para las plantillas. Supabase Auth debe usar también Resend como **SMTP personalizado**, porque el SMTP por defecto de Supabase tiene un límite de envío muy bajo y solo sirve para pruebas. Envío desde un dominio propio verificado (SPF, DKIM y DMARC) para no caer en spam. Detalle en la sección 7.
- **Claves de API de Supabase:** usa las claves nuevas: la **publishable** (`sb_publishable_…`) en el navegador y la **secret** (`sb_secret_…`) solo en el servidor. Las antiguas `anon` y `service_role` (JWT) quedan obsoletas a finales de 2026. En este prompt, "anon key" significa la publishable key, y "`service_role`" significa la secret key (que actúa con el rol de Postgres `service_role` y se salta RLS). En el servidor, la identidad del usuario se comprueba con `getClaims()` o `getUser()`, nunca solo con `getSession()`.
- **Acceso a datos:** `@supabase/ssr` en Server Components, Server Actions y Route Handlers. Las mutaciones van por **Server Actions** validadas con **Zod**, pero recuerda que la Data API de Supabase permite escribir directamente en las tablas: las mismas reglas deben estar también en Postgres (sección 12). Nunca expongas la `service_role` key al cliente; ninguna variable `NEXT_PUBLIC_` puede contener un secreto.
- **Migraciones y semilla:** carpeta `supabase/migrations` con SQL versionado y solo hacia delante (esquemas, tablas, enums, restricciones, índices, permisos por columna, políticas RLS, funciones y triggers) y `supabase/seed.sql` con los datos de ejemplo. Genera los tipos con `supabase gen types typescript`.
- **Tareas programadas:** **Vercel Cron** (en `vercel.json`) que llama a `/api/cron/tareas`, protegido con `CRON_SECRET`, para la confirmación automática a las 72 h, la caducidad de solicitudes sin respuesta, los recordatorios por email, el reintento de emails fallidos y la purga de datos caducados. En producción (Vercel Pro) se ejecuta **cada hora**; en el plan Hobby (desarrollo) solo puede ejecutarse una vez al día. Todas las tareas son idempotentes, así que la lógica funciona con las dos frecuencias (los emails normales se envían al momento y no dependen del cron). **Vercel solo ejecuta los cron jobs en los despliegues de producción, nunca en las previews:** en staging (sección 16) el mismo endpoint lo llama una GitHub Action programada (`.github/workflows/cron-staging.yml`) con `CRON_SECRET`. Cada ejecución avisa a un monitor de cron (Sentry Cron Monitors), que lanza una alerta si una ejecución no llega o falla.
- **Límite de peticiones (rate limiting):** con la tabla `private.rate_limits` en Postgres, comprobada dentro de las propias funciones de la base de datos (decisión y motivos en el Anexo A.1). No se usa Upstash en el MVP.
- **Imágenes subidas:** compresión y recodificación en el cliente antes de subir (para respetar el límite de 4,5 MB del cuerpo de las funciones de Vercel) y reprocesado en el servidor con `sharp`, que **elimina los metadatos EXIF** (incluida la ubicación GPS).
- **Monitorización:** **Sentry** (plan gratuito, con la **región de datos de la UE**) para errores de cliente y servidor, sin enviar datos personales (`sendDefaultPii: false` y limpieza de emails y teléfonos en los eventos), y sus Cron Monitors para el cron. Un monitor de disponibilidad externo gratuito (por ejemplo, UptimeRobot o Better Stack) comprueba cada pocos minutos la home y `/api/salud` y avisa por email.
- **Analítica:** ninguna con cookies en el MVP. Si se añade, Vercel Web Analytics y Speed Insights, que no usan cookies.
- **Iconos:** `lucide-react`. **Fuentes:** `next/font/google`. **Animaciones:** Motion para React (antes Framer Motion) y transiciones CSS.
- **Pagos:** detrás de una interfaz `PaymentProvider` con los métodos `autorizar`, `capturar` (admite un importe menor que el autorizado), `reembolsar` (total o parcial) y `liquidarProfesional`, con dos implementaciones: `simulado` (fases 1 a 8) y **Stripe Connect** (fase 9). Se elige con `PAGOS_PROVEEDOR`. **Con pagos simulados la web no se abre al público:** solo funciona en staging o en una beta cerrada con código de invitación, con un banner visible ("Beta: los pagos son simulados y no se cobra nada") y la comisión a 0. El build de producción falla si `VERCEL_ENV=production` y `PAGOS_PROVEEDOR=simulado`, salvo que `BETA_CERRADA=true`. Guarda cada movimiento en la tabla de pagos con sus estados.
- **Tests:** **Vitest** para unidades y lógica, **pgTAP** (o Vitest contra la base de datos local) para las políticas RLS y **Playwright** para los flujos end to end, con **axe** para accesibilidad. En local, los emails se capturan con el buzón de pruebas que levanta `supabase start` (Inbucket/Mailpit), y el proveedor de email tiene un modo de test que no envía de verdad. Turnstile usa sus claves de test en local y en CI.
- **Integración continua:** GitHub Actions con `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`, `pnpm audit --prod` (falla con vulnerabilidades altas o críticas), `supabase db advisors --type security --fail-on warn` sobre la base de datos local de CI (sin `--fail-on` el comando siempre termina en 0 y la CI nunca falla; comprueba las opciones de la versión de la CLI fijada, porque cambiaron en la v3) y la comprobación de que los tipos generados están al día, más Dependabot para las dependencias. Otra GitHub Action programada hace la copia de seguridad diaria cifrada de la base de datos (sección 12.5).
- **Coste:** el desarrollo y staging funcionan con los planes gratuitos. **En producción** (uso comercial) hacen falta como mínimo:
  - **Vercel Pro**, porque el plan Hobby solo permite uso personal y no comercial.
  - **Resend Pro**, porque el plan gratuito tiene un límite de 100 emails al día y cada trabajo genera unos 15 emails más los del chat.
  - Recomendado, **Supabase Pro**: tiene copias automáticas y el proyecto no se pausa.

  Cloudflare Turnstile y Sentry pueden seguir en su plan gratuito. El README incluye una tabla con el coste mensual estimado y los límites de cada plan. El despachador de emails registra los errores de cuota y los muestra como alerta en `/admin`.

## 1. Qué es el producto

- **Clientes:** eligen un servicio, escogen al profesional que más les convence, abren un chat con una solicitud, reciben un presupuesto, y pagan por la web cuando el trabajo está hecho.
- **Profesionales:** reciben solicitudes en su panel de notificaciones y por email, responden con un presupuesto, hacen el trabajo y cobran por la web.
- **Modelo de ingresos:** la plataforma se queda una **comisión de cada trabajo** (10 % en el MVP, configurable con la variable de entorno `COMISION_PCT`). Por eso **todo el proceso (contacto, presupuesto, confirmación y pago) debe ocurrir dentro de la web**, y el diseño debe impedir y desincentivar que cliente y profesional se contacten por fuera (ver sección 8).
- **Zona de servicio:** Ciudad Real capital y los municipios limítrofes de **Miguelturra** y **Poblete**, ampliable desde la tabla de barrios sin desplegar. A un usuario de fuera de la zona se le dice con claridad ("Aún no llegamos a tu zona") y puede apuntarse a una lista de espera.
- **Papel de webServicios:** es un intermediario. El contrato del servicio es entre el cliente y el profesional, que es un empresario (autónomo o sociedad). La web lo dice de forma visible en el perfil del profesional, en el presupuesto y en las condiciones (sección 13).

## 2. Secciones de servicios

Cada sección tiene su icono, sus tipos de profesional y una indicación de si exige habilitación oficial. Los profesionales de oficios con habilitación solo aparecen si su certificado está verificado (estado guardado en base de datos), y llevan la insignia **"Habilitación verificada"** con el nombre del certificado.

| Sección | Profesionales | ¿Requiere habilitación? |
|---|---|---|
| Agua y fontanería | Fontanero, instalador de gas | Sí, para gas |
| Electricidad | Electricista, instalador autorizado | Sí, para boletines |
| Climatización | Frigorista, técnico de calderas, deshollinador | Sí (RITE / gases fluorados) |
| Cocina y baño | Técnico de electrodomésticos, montador de cocinas, reformista, albañil | No |
| Carpintería y cerramientos | Carpintero, carpintero de aluminio y PVC, persianero, cerrajero | No |
| Paredes y suelos | Pintor, albañil, alicatador, parquetista, yesero o pladurista | No |
| Tejado y fachada | Tejador, impermeabilizador, albañil, trabajos verticales | Formación en altura |
| Exterior | Jardinero, técnico de piscinas, instalador de riego, herrero, toldero | No |
| Seguridad y tecnología | Instalador de seguridad, antenista, técnico de domótica | Sí, para alarmas y telecomunicaciones |
| Energía | Instalador fotovoltaico, electricista autorizado, instalador de aerotermia | Sí |
| Limpieza y plagas | Limpiador, técnico de control de plagas | Sí, para plagas |
| Mudanzas y montaje | Empresa de mudanzas, montador de muebles, manitas | No |

Las secciones, los tipos de profesional y los certificados requeridos se guardan en tablas (no en código), para poder añadir más sin desplegar.

## 3. Flujo del cliente

1. **Elige el servicio.** Inicio con buscador ("¿Qué necesitas?", con autocompletado: "grifo" sugiere "Agua y fontanería · Fontanero"). El autocompletado consulta una tabla de palabras clave por tipo de profesional (con búsqueda sin tildes, por ejemplo con `unaccent` o `pg_trgm`) y tiene límite de peticiones por IP. Debajo, la rejilla de las 12 secciones. Al entrar en una sección, puede filtrar por tipo de profesional (por ejemplo, en Climatización: Frigorista, Técnico de calderas, Deshollinador).
   - **Ubicación del cliente:** un selector de barrio o municipio en la cabecera (sin geolocalización por defecto), guardado en `localStorage` y reflejado en la URL (`?barrio=`), que se usa para calcular las distancias. Si no ha elegido ninguno, el orden "Más cerca" se desactiva y se le invita a elegirlo.
   - **Secciones o tipos sin profesionales disponibles:** estado vacío con "Aún no hay profesionales de este tipo en tu zona" y un botón "Avísame cuando haya" (lista de espera con email y consentimiento, sección 13). Esas páginas de aterrizaje llevan `noindex` y no entran en el sitemap hasta que tengan profesionales.
2. **Elige al profesional que más le convence.** Lista de tarjetas con: foto, nombre de pila e inicial del apellido o nombre comercial, puntuación media con estrellas, número de reseñas, **número de trabajos realizados en webServicios**, **distancia aproximada** ("a 2,4 km", calculada en Postgres con la fórmula de Haversine entre el barrio del cliente y el barrio o zona base del profesional, nunca su dirección), tiempo medio de respuesta, insignias y precio orientativo "desde". Ordenar por: Recomendados, Más cerca, Más trabajos, Mejor puntuación, Más reseñas. Junto al selector de orden, un enlace **"¿Cómo ordenamos?"** que explica en lenguaje claro los criterios de "Recomendados" (transparencia del orden de los resultados). Filtros (en hoja inferior en móvil): solo verificados, puntuación mínima, distancia máxima, disponibilidad. Orden, filtros y página se reflejan en la URL (`searchParams`) para poder compartir y volver atrás. Al tocar una tarjeta se abre su **perfil público**: galería de trabajos, servicios, zona que cubre, credenciales verificadas y reseñas con desglose por estrellas, con la nota **"Solo pueden valorar clientes que han pagado el trabajo en webServicios"**. El perfil muestra también:
   - las **respuestas del profesional a sus reseñas**;
   - un enlace "Denunciar" en el perfil, en cada reseña y en cada foto, disponible sin cuenta (sección 13);
   - el aviso "Profesional autónomo o empresa. El servicio lo contratas con él; webServicios actúa como intermediario".

   Los profesionales en **modo vacaciones** no aparecen en los listados mientras dure la pausa, y su perfil muestra "No acepta solicitudes hasta el [fecha]".
3. **Abre el chat y a la vez una solicitud.** Botón principal "Solicitar presupuesto". Se abre un formulario corto (una pregunta por pantalla, con barra de progreso): qué necesita, detalles según la sección, fotos opcionales (comprimidas, sin EXIF y subidas a Storage), urgencia (Hoy, Esta semana, Sin prisa), fecha preferida y barrio. **Para no frenar al cliente, puede rellenar el formulario sin cuenta**; la cuenta se pide en el último paso, con **"Continuar con Google"** como opción destacada (es la más rápida porque no necesita confirmar el email) y email y contraseña como alternativa. El último paso incluye la información básica de protección de datos (sección 13) y Turnstile en modo invisible o gestionado, para que no añada fricción. El borrador se conserva:
   - Con Google y los avisos por email ya aceptados, la solicitud se envía al momento.
   - Con email y contraseña, la solicitud queda en estado "pendiente de confirmar tu email" y **se envía automáticamente** en cuanto el cliente pulsa el enlace de confirmación y acepta los avisos por email (sección 6). La pantalla de espera lo explica: "Te hemos enviado un email. Confírmalo y tu solicitud saldrá al momento".
   - Los borradores de solicitudes de cuentas que nunca se confirman se borran a los 7 días (cron).
   - Al enviarse, se crea en una sola transacción la solicitud, el **ticket** del trabajo (sección 7), **una conversación de chat ligada a ella**, la primera tarjeta del chat con la solicitud, la notificación dentro de la web y los emails para cliente y profesional.
   - **Si el profesional no responde:**
     - a las 24 h (configurable) recibe un recordatorio por email;
     - a las 48 h sin ninguna respuesta, el trabajo pasa a `sin_respuesta` y el cliente recibe un email con otros profesionales recomendados del mismo tipo;
     - el email y la web ofrecen el botón **"Enviar a otro profesional"**, que copia la solicitud (con sus fotos) en un trabajo nuevo con un clic;
     - las solicitudes sin respuesta cuentan en contra del profesional en el orden "Recomendados".
4. **Recibe el presupuesto.** Aparece en el chat en tiempo real como una tarjeta especial con desglose (mano de obra, materiales, IVA, total, siempre con el IVA incluido en el precio final que ve el cliente), plazo, fecha propuesta y validez, y le llega un email con el mismo resumen. Botones "Aceptar presupuesto" y "Rechazar". Al aceptar, el cliente marca la casilla del **derecho de desistimiento** (sección 13) y **registra su método de pago**: el importe queda autorizado o retenido, pero el profesional no lo recibe todavía. Entonces se comparte la dirección exacta con el profesional.
   - **Visita de valoración:** si el profesional necesita ver el trabajo antes de presupuestar, envía una **propuesta de visita** en lugar del presupuesto (fecha y franja; gratuita en el MVP). El cliente la acepta o propone otra fecha. La dirección se comparte solo para la visita, y el profesional deja de verla si después no se acepta ningún presupuesto. Tras la visita, el profesional envía el presupuesto.
   - **Cambio de fecha:** cualquiera de los dos puede proponer una fecha nueva desde el chat (tarjeta "Cambio de fecha"), y la otra parte la acepta o la rechaza. Cada cambio queda en el historial del trabajo.
   - **Trabajo adicional:** si durante el trabajo aparece algo no previsto, el profesional envía un **presupuesto adicional** (mismo formulario, ligado al principal). No se cobra hasta que el cliente lo acepta, y al aceptarlo se autoriza la diferencia. El profesional no puede subir el precio de ninguna otra forma.
   - **Cancelaciones:** el cliente puede cancelar gratis hasta 24 h antes de la fecha programada (plazo configurable); después, la cancelación queda registrada como tardía. En el MVP no hay penalización económica, pero en `/admin` se cuentan y se muestran las cancelaciones tardías y las veces que un profesional no se presenta (incidencia "no se presentó"). La política está explicada en `/condiciones`.
5. **Confirma el trabajo hecho.** Cuando el trabajo termina, el cliente pulsa "Marcar como hecho". La tarjeta muestra el estado de las dos confirmaciones (cliente ✓, profesional ✓). Si solo confirma una parte, la otra recibe un recordatorio por email; si el cliente no responde en 72 h y no abre una incidencia, el cron lo confirma automáticamente (y se le avisa por email antes y después). Hay un botón "Tengo un problema" para abrir una incidencia en vez de confirmar.
6. **Se realiza el cobro.** Con las dos confirmaciones se captura el pago, se descuenta la comisión, se muestra el recibo y se envía por email. Después se pide la reseña (estrellas y comentario), que solo puede dejar quien ha pagado por la web (garantizado por una política RLS o una restricción en base de datos, no solo en la interfaz).
   - El cobro va acompañado de un **recibo descargable en PDF**, que dice que no es una factura: la factura del servicio la emite el profesional (sección 13).
   - El profesional puede responder una sola vez a cada reseña; la respuesta es pública, pasa por el filtro de contacto y se puede moderar.

Muestra en todo momento una **línea de tiempo del trabajo**: Solicitado, Presupuestado, Aceptado, En curso, Hecho, Pagado, Valorado. El estado es un `enum` en Postgres y las transiciones válidas se controlan **en la propia base de datos**, con un trigger que rechaza los saltos de estado no permitidos aunque alguien intente un `UPDATE` directo por la API (sección 12.2). **Cada cambio de estado genera su email de ticket y una entrada en `audit_log`.**

## 4. Flujo del profesional

1. **Notificación de cliente.** En su panel hay un icono de campana con contador y un panel de notificaciones en tiempo real ("Nueva solicitud de Laura M. · Fuga en baño · Barrio Larache · Urgente"). La misma notificación le llega por email como ticket. También ve una bandeja de solicitudes nuevas.
2. **Lee y acepta la solicitud con un presupuesto.** Desde la solicitud abre el chat y pulsa "Enviar presupuesto", que abre un **formulario**: concepto, partidas (mano de obra, materiales, desplazamiento) con su tipo de IVA, total calculado automáticamente (y recalculado en la base de datos, nunca confiando en el total del cliente), fecha propuesta, duración estimada, validez y notas. Si necesita cambiar un presupuesto ya enviado, se crea una versión nueva (sección 12.3). También puede rechazar la solicitud con un motivo o, si necesita ver el trabajo antes, proponer una visita de valoración (sección 3, paso 4).
3. **Hace el trabajo.** Lo ve en "Trabajos activos" con la fecha y la dirección (legible solo tras la aceptación del cliente, garantizado por RLS). Recibe un email de recordatorio el día anterior.
4. **Confirma el trabajo hecho.** Pulsa "Marcar como hecho" y puede añadir fotos del resultado (sin EXIF).
5. **Se realiza el cobro.** Ve el estado del pago y un apartado "Mis cobros" con el importe bruto, la comisión de webServicios y el neto que recibe. Cada cobro le llega por email con ese mismo desglose.

El panel del profesional tiene: Notificaciones, Solicitudes, Mensajes, Trabajos activos, Cobros, Mi perfil público, **Disponibilidad** (franjas semanales y **modo vacaciones** con fecha de vuelta) y Verificación (identidad, certificados y seguro: pendiente, verificado o caducado). Incluye una pantalla mínima de **administración** (`/admin`, solo para usuarios con rol admin **y con MFA verificado**, ver sección 12) para:
- verificar identidades y certificados;
- moderar fotos, respuestas a reseñas y denuncias;
- revisar reportes e incidencias, con reembolsos parciales;
- **suspender o reactivar a cualquier usuario**, cliente o profesional, con un motivo que se le comunica (sección 13);
- **gestionar el catálogo**: secciones, tipos de profesional, palabras clave, certificados, barrios y tipos de IVA;
- responder las consultas de soporte;
- ver el registro de emails enviados y fallidos y consultar el registro de auditoría;
- ver las **métricas del negocio**, calculadas desde la base de datos, agregadas y sin cookies: solicitudes, tasa y tiempo de respuesta, conversión solicitud → presupuesto → pago, volumen cobrado, comisión, cancelaciones e incidencias, por semana y por sección;
- exportar los datos de DAC7 y el resumen mensual de comisiones (sección 13).

## 5. Perfil con datos personales

Un apartado **"Mi perfil"** para los dos roles, privado y editable:

- **Cliente:** foto, nombre y apellidos, email (si cambia, se vuelve a confirmar), teléfono (solo para avisos de la plataforma, nunca visible para el profesional), direcciones guardadas, métodos de pago (simulados), historial de trabajos, **preferencias de notificaciones** (los avisos del servicio están siempre activos y se muestran bloqueados con su explicación; las novedades y promociones se pueden activar o desactivar), cuentas vinculadas (Google), cambiar contraseña, **descargar mis datos** (exportación en JSON de todo lo que la plataforma guarda del usuario) y eliminar cuenta.
- **Profesional:** todo lo anterior más:
  - datos fiscales: NIF, razón social, alta de autónomo o empresa, **domicilio fiscal y fecha y lugar de nacimiento**, que exige la comunicación DAC7 a Hacienda (sección 13);
  - IBAN para los cobros (con Stripe Connect, en la fase 9, lo gestiona Stripe);
  - **verificación de identidad**: foto del DNI o NIE que revisa un admin y que se borra tras la decisión, de la que solo queda el resultado (con Stripe Connect la sustituye la verificación de Stripe);
  - las secciones y los tipos de profesional que ofrece, la zona de trabajo (radio en km desde Ciudad Real), la subida de certificados y del seguro de responsabilidad civil, y la edición de su perfil público (foto, descripción, galería, precios orientativos).

Separa visualmente lo que es **privado** (candado) de lo que se muestra en el **perfil público**. En base de datos, los datos privados (teléfono, apellidos completos, NIF, IBAN, direcciones) van en **tablas separadas** de los datos públicos, con RLS que solo permite leerlos al propio usuario (y al admin). El perfil público se sirve desde una vista con `security_invoker = true`, que no se une con `auth.users` y que solo expone el slug, el nombre de pila e inicial o nombre comercial. **NIF e IBAN se guardan cifrados** (cifrado en la aplicación con AES-256-GCM y la clave `DATA_ENCRYPTION_KEY` solo de servidor; elegido frente a Supabase Vault por los motivos del Anexo A.1) y en la interfaz solo se muestran enmascarados (`ES12 •••• •••• 1234`). Los certificados y el seguro van a un bucket privado de Storage, servidos solo con URLs firmadas de corta duración.

**Eliminar cuenta:** borra o anonimiza los datos personales. Los trabajos, pagos y recibos se conservan anonimizados el tiempo que exija la normativa fiscal, y las reseñas se mantienen como "Usuario eliminado". Documenta en el README qué se borra, qué se anonimiza y durante cuánto tiempo se conserva cada cosa.

## 6. Cuentas, acceso y consentimiento de avisos por email

### 6.1 Registro con email y contraseña (confirmación obligatoria)

- Formulario con nombre, email, contraseña (con indicador de seguridad, mínimo 10 caracteres y comprobación de contraseñas filtradas si Supabase lo permite en el plan) y rol (cliente o profesional; el profesional sigue después con `/pro/alta`). Turnstile protege el registro, el login, la recuperación de contraseña y el reenvío de emails.
- Debajo del botón, la **primera capa informativa de protección de datos** (responsable, finalidad, base jurídica, derechos y enlace a `/privacidad`) y la casilla obligatoria, sin marcar, de aceptación de las condiciones de uso, que incluye la declaración de ser **mayor de 18 años**.
- Al enviarlo, Supabase Auth manda un **email de confirmación** con plantilla propia en español, con la marca de webServicios y un botón "Confirmar mi cuenta". Activa "Confirm email" en Supabase: **sin confirmar, la cuenta no puede iniciar sesión ni usar la app**.
- Pantalla `/verifica-tu-email` con el email al que se ha enviado, botón "Reenviar email" (con cuenta atrás de 60 s y límite de peticiones también en el servidor) y "Cambiar email".
- El enlace lleva a `/auth/confirmar`, que valida el token, abre la sesión y muestra "Tu cuenta está creada". Justo después se envía un **segundo email de bienvenida** ("Tu cuenta en webServicios ya está activa"), que es la confirmación final de que la cuenta existe.
- Gestiona los casos de error con mensajes amables: enlace caducado (con botón para pedir otro), enlace ya usado y email ya registrado (sin revelar si la cuenta existe, sugiriendo iniciar sesión o recuperar la contraseña).
- Incluye "He olvidado mi contraseña" con email de recuperación, también con plantilla propia.
- **Redirecciones seguras:** cualquier parámetro de vuelta (`next`, `redirectTo`) en `/auth/confirmar`, `/auth/callback` y `/login` se valida con una función común que solo acepta rutas internas relativas (que empiecen por `/` y no por `//`). Nada de redirecciones abiertas.

### 6.2 Registro e inicio de sesión con Google

- Botón **"Continuar con Google"** en `/login`, `/registro` y en el último paso de la solicitud, siguiendo las pautas de marca de Google para el botón.
- Proveedor Google de Supabase Auth, con la ruta de retorno `/auth/callback`. Google ya verifica el email, así que no hace falta el email de confirmación, pero sí se envía el de bienvenida.
- En el primer acceso con Google se pide lo que falte: rol (cliente o profesional), nombre a mostrar y la aceptación de las condiciones, con la misma información de protección de datos que en el registro con email.
- Si ya existe una cuenta con ese email creada con contraseña, se vincula a la misma cuenta y no se duplica (identity linking de Supabase). Solo se vincula si esa cuenta tiene el email confirmado. Una cuenta con contraseña sin confirmar no se vincula y se descarta, para evitar que alguien registre antes el email de otra persona y se quede con su cuenta (test en la fase 2).

### 6.3 Activar avisos por email (paso obligatorio)

- Tras confirmar la cuenta (o tras el primer acceso con Google) aparece la pantalla `/bienvenida/avisos`: "Activa los avisos por email". Explica en pocas líneas que por email llegan las solicitudes, presupuestos, confirmaciones, recordatorios y cobros, y que sin ellos no se puede seguir un trabajo.
- Casilla **obligatoria** (sin marcar por defecto): "Acepto recibir por email los avisos de mis trabajos, pagos y cuenta". El botón **"Activar avisos"** solo se habilita al marcarla.
- Casilla **opcional y separada**, sin marcar: "Quiero recibir novedades y promociones de webServicios".
- **Sin aceptar la casilla obligatoria no se puede usar la app:** `proxy.ts` redirige a `/bienvenida/avisos` cualquier ruta privada mientras no exista el consentimiento, y las Server Actions también lo comprueban.
- Guarda el consentimiento en una tabla `consentimientos` (usuario, tipo, versión del texto, fecha de aceptación y de retirada). Si se publica una versión nueva del texto, se vuelve a pedir. Usa la misma tabla para la aceptación de las condiciones de uso.
- **Por qué está separado así:** según el RGPD y la LSSI, los avisos necesarios para prestar el servicio (los del trabajo, los cobros y la cuenta) se pueden exigir porque forman parte del contrato, pero el consentimiento para publicidad no se puede imponer como condición para usar la web. Por eso solo la primera casilla es obligatoria. Recoge esta explicación en un comentario del código y en el README.

### 6.4 Cuentas de administración

- Los usuarios con rol admin deben tener **MFA con TOTP** (Supabase Auth MFA) obligatorio. `/admin` y todas las Server Actions de admin exigen nivel de sesión `aal2`; si no lo tiene, se le lleva a configurar o verificar el segundo factor.
- El rol admin no se puede asignar desde la interfaz: solo por SQL o por la semilla.

## 7. Notificaciones por email en forma de tickets

Todas las notificaciones importantes se envían **por email** (además de aparecer en la campana de la web). Funcionan como un **sistema de tickets**:

### 7.1 Tickets

- **Cada trabajo tiene un ticket** con un código legible y único, por ejemplo `TK-2026-000123`, creado al enviarse la solicitud.
- Todos los emails de ese trabajo llevan el código en el asunto: `[TK-2026-000123] Presupuesto recibido · Fuga en baño`. Además usan las cabeceras `Message-ID`, `In-Reply-To` y `References` para que el cliente de correo los agrupe en **un único hilo por trabajo**.
- Cada email muestra la tarjeta del ticket: código, servicio, estado actual con la línea de tiempo, próximos pasos e importe si lo hay, y un botón principal que lleva a la pantalla exacta de la web (chat, presupuesto, confirmación o recibo).
- Los cobros tienen además su propio **número de recibo** (`RC-2026-000045`), correlativo y sin huecos por año (sección 12.3), que aparece en el email y en "Mis cobros".
- En la web, cada trabajo muestra su código de ticket y un historial de los emails enviados.

### 7.2 Emails que se envían

| Evento | Cliente | Profesional |
|---|---|---|
| Confirmación de registro (Supabase Auth) | ✓ | ✓ |
| Bienvenida: cuenta creada y activa | ✓ | ✓ |
| Solicitud enviada (ticket abierto) | ✓ | |
| Nueva solicitud recibida | | ✓ |
| Solicitud rechazada por el profesional | ✓ | |
| Nuevos mensajes en el chat (agrupados: como máximo uno por conversación hasta que el usuario la abra) | ✓ | ✓ |
| Presupuesto recibido (con desglose) | ✓ | |
| Presupuesto aceptado o rechazado (con la dirección, solo si se acepta) | | ✓ |
| Pago autorizado (importe retenido, aún no cobrado) | ✓ | |
| Recordatorio el día antes del trabajo | ✓ | ✓ |
| La otra parte ha marcado el trabajo como hecho: confirma | ✓ | ✓ |
| Aviso de confirmación automática (24 h antes del plazo de 72 h) y confirmación realizada | ✓ | ✓ |
| Cobro realizado: recibo con total pagado | ✓ | |
| Cobro liquidado: bruto, comisión de webServicios y neto | | ✓ |
| Valora el trabajo | ✓ | |
| Nueva reseña recibida | | ✓ |
| Recordatorio: solicitud sin responder (24 h) | | ✓ |
| Solicitud sin respuesta, con otros profesionales recomendados (48 h) | ✓ | |
| Propuesta de visita y visita confirmada | ✓ | ✓ |
| Propuesta de cambio de fecha, aceptada o rechazada | ✓ | ✓ |
| Presupuesto adicional recibido, aceptado o rechazado | ✓ | ✓ |
| Trabajo cancelado | ✓ | ✓ |
| Respuesta del profesional a tu reseña | ✓ | |
| Contenido retirado o cuenta suspendida, con el motivo y cómo recurrir | ✓ | ✓ |
| Lista de espera: ya hay profesionales en tu zona o sección | ✓ | |
| Incidencia abierta, actualizada y resuelta | ✓ | ✓ |
| Certificado verificado, rechazado o a punto de caducar (30 días antes) | | ✓ |
| Cambio de email, de contraseña o nuevo inicio de sesión con MFA (admin) | ✓ | ✓ |

### 7.3 Reglas de los emails

- **Plantillas con React Email**, una por evento, con un componente base común: logo, colores y tipografía de la marca, versión en texto plano, buena lectura en móvil y en modo oscuro, y pie con los datos del aviso legal y enlace a las preferencias de notificaciones.
- Remitente `webServicios <avisos@[DOMINIO]>` con `Reply-To` a una dirección que no se lee. Cada email incluye: **"No respondas a este correo. Para hablar con el profesional, entra en el chat de webServicios"**, para que la conversación no se vaya al correo.
- **Ningún email incluye datos de contacto de la otra parte** ni datos sensibles (NIF, IBAN completo, dirección salvo en el email de presupuesto aceptado al profesional). Todo texto escrito por usuarios que aparezca en un email (mensajes, notas del presupuesto, reseñas) pasa antes por el filtro de contacto de la sección 8 y se escapa como texto, nunca como HTML.
- Los emails de publicidad solo se envían a quien marcó la casilla opcional y llevan enlace para darse de baja con un clic (cabeceras `List-Unsubscribe` y `List-Unsubscribe-Post`). Los avisos del servicio no se pueden desactivar.
- **Fiabilidad:** usa una tabla `email_outbox` (destinatario, plantilla, datos, ticket, estado, intentos, error, clave de idempotencia). Cada evento inserta su email en la misma transacción que el cambio de estado; después se envía al momento con `after()` de Next.js, y el cron reintenta los fallidos (máximo 3 intentos). La clave de idempotencia impide enviar dos veces el mismo email. Los registros enviados se purgan a los 12 meses (plazo configurable).
- Registra los eventos de Resend (entregado, rebotado, marcado como spam) mediante un webhook en `/api/webhooks/resend` verificado con su firma, y muestra en la web un aviso si el email del usuario rebota ("No podemos enviarte avisos a este email. Revísalo en tu perfil").
- Todo el envío pasa por una interfaz `EmailProvider` con dos implementaciones: Resend (producción) y una de test que guarda los emails en la base de datos o en el buzón local, para poder comprobarlos en los tests.

## 8. Evitar el contacto fuera de la web (muy importante)

La plataforma vive de la comisión, así que el diseño debe impedir que cliente y profesional intercambien datos de contacto:

- **Ningún dato de contacto es público:** sin teléfono, email, web ni redes sociales en perfiles, fotos de la galería o descripciones. Los profesionales se muestran con nombre de pila e inicial o nombre comercial.
- **Filtro en el chat, en todos los campos de texto libre y en los emails** (solicitud, presupuesto, descripción del perfil, reseñas): detecta y oculta teléfonos (incluidos los escritos con espacios, puntos o en letras, como "seis seis seis…"), emails, URLs, usuarios de redes ("@", "insta", "whatsapp", "llámame al"). El texto detectado se sustituye por "•••• oculto" y aparece un aviso amable: "Por tu seguridad, los datos de contacto se comparten solo dentro de webServicios".
  - Implementa el filtro como una función TypeScript pura y compartida (`lib/contact-filter.ts`) con expresiones regulares, diseñadas para no ser vulnerables a ReDoS (sin cuantificadores anidados) y con un límite de longitud de entrada.
  - Úsala **en el cliente** para avisar mientras se escribe y **obligatoriamente en el servidor** (Server Action) antes de guardar cualquier texto. Como la Data API permite escribir sin pasar por las Server Actions, hay además un **trigger SQL equivalente** (`private.filtrar_contacto()`, Anexo A.1) con las mismas reglas; las dos implementaciones comparten el fichero de casos `tests/fixtures/contact-filter.json`. Lo que se guarda en base de datos ya va filtrado; el original solo se conserva en una tabla de moderación accesible para admin, **durante un máximo de 12 meses** (plazo configurable, purgado por el cron) y con este tratamiento explicado en la política de privacidad.
  - Registra cada detección (usuario, conversación, tipo) para detectar reincidentes.
  - Incluye **tests unitarios** con al menos 20 casos: teléfonos con espacios, puntos, guiones y prefijo +34, números en letras, emails ofuscados ("arroba", "punto com"), URLs sin "http", menciones a redes, y falsos positivos que NO deben ocultarse (precios, fechas, medidas como "60 x 60 cm", códigos de ticket como "TK-2026-000123").
- **Fotos de la galería:** las fotos nuevas del perfil público quedan en estado "pendiente" hasta que un admin las aprueba en `/admin`, porque pueden llevar un teléfono o un logo con la web escritos.
- **Fotos en el chat:** cliente y profesional pueden enviarse fotos (máximo 5 por mensaje y 50 por conversación, sin EXIF, en un bucket privado). No se moderan antes de enviarse, porque frenarían el trabajo, pero pueden llevar un teléfono escrito: por eso el aviso de esta sección se muestra junto al botón de adjuntar y cualquier foto se puede reportar.
- **La dirección exacta** se comparte solo cuando el cliente acepta el presupuesto (RLS), y el nombre completo del cliente nunca se muestra.
- **Llamadas, si hacen falta,** con un botón "Llamar a través de webServicios" (número enmascarado), representado como una función futura ("Próximamente").
- **Incentivos para quedarse dentro,** recordados en el chat, en los emails y en el pago: el pago queda retenido hasta que el trabajo esté hecho, **protección del pago** si algo sale mal (definida en `/condiciones`: qué cubre, con qué límites, en qué plazo y cómo se reclama; ningún texto de la web ni de los emails promete más de lo que diga ahí), reseñas que solo cuentan si el trabajo se paga por la web (y que suben al profesional en los resultados), factura automática.
- **Aviso en las condiciones y en el alta del profesional:** desviar clientes fuera de la plataforma puede suponer la suspensión de la cuenta. Añade un enlace discreto "Reportar" en cada conversación y "Denunciar" en cada perfil, reseña y foto pública (también sin cuenta, con Turnstile). Los dos crean un registro en la tabla de reportes (con límite de peticiones).

## 9. Sistema visual

- **Mobile first:** diseña a 375 px y escala a 768 y 1280 px (breakpoints de Tailwind). Objetivos táctiles de al menos 44 × 44 px. Barra de navegación inferior en móvil (cliente: Inicio, Buscar, Mis trabajos, Mensajes, Perfil; profesional: Panel, Solicitudes, Mensajes, Cobros, Perfil). Botón principal fijo abajo en perfiles y formularios.
- **Tipografía profesional:** títulos en **Plus Jakarta Sans** (600 a 800) y texto en **Inter** (400 a 600), cargadas con `next/font` (con `display: swap` y solo los pesos usados). Escala fluida con `clamp()`, texto base de 16 px en móvil, números tabulares en precios (`tabular-nums`).
- **Color:** base neutra cálida, primario de confianza azul petróleo (#0F5E63), acento naranja teja (#E8743B) para los botones principales, verde para verificaciones y pagos completados, ámbar para estrellas. **Contraste AA comprobado en las dos combinaciones de modo claro y oscuro** (ojo con el texto blanco sobre el naranja: si no llega a 4,5:1, oscurece el tono del botón). Todo en variables CSS mapeadas en Tailwind, con **modo oscuro** según `prefers-color-scheme`. Los emails usan la misma paleta.
- **Forma:** radios de 12 a 16 px en tarjetas, botones y chips redondeados, sombras suaves, rejilla de 8 px.
- **Iconos:** `lucide-react`, un icono por sección (guardado como nombre en la tabla de secciones).
- **Imágenes:** `next/image` con `width` y `height` o `sizes` siempre definidos, para no provocar saltos de diseño, y `images.remotePatterns` limitado al dominio de Supabase Storage. Para los profesionales de ejemplo usa avatares con iniciales o ilustraciones genéricas, no fotos de personas reales.
- **Identidad básica:**
  - un logotipo provisional en SVG (el nombre con la tipografía de títulos y un icono sencillo) hasta que exista el definitivo;
  - `icon.svg`, `favicon.ico` y `apple-icon.png`;
  - `manifest.webmanifest` con el nombre, los colores y los iconos;
  - `themeColor` para modo claro y oscuro.

## 10. Animaciones y microinteracciones

Rápidas y útiles (150 a 300 ms, `cubic-bezier(.2,.8,.2,1)`), animando solo `transform` y `opacity`:

- Entrada escalonada de las secciones y tarjetas de profesionales al hacer scroll.
- Autocompletado del buscador que aparece suave y resalta el texto coincidente.
- Formulario de solicitud con transición lateral entre pasos y barra de progreso animada.
- Mensajes del chat que entran desde abajo, indicador "escribiendo…" (Realtime Presence o Broadcast), y la tarjeta de presupuesto que aparece con un pequeño rebote.
- Campana de notificaciones que se agita al llegar una nueva solicitud y contador que sube.
- Pantalla de "Revisa tu email" con un sobre animado, y check que se dibuja al confirmar la cuenta y al activar los avisos.
- Línea de tiempo del trabajo que se rellena al avanzar de estado; check de "hecho" que se dibuja; pequeña celebración (confeti discreto) al completarse el pago.
- Skeleton loaders con `loading.tsx` y Suspense en lugar de spinners. Hoja inferior de filtros con efecto muelle.
- Actualizaciones optimistas (`useOptimistic`) al enviar mensajes y cambiar estados.
- Respeta `prefers-reduced-motion` sustituyendo los movimientos por fundidos.
- **Carga diferida:** el confeti, las animaciones complejas y las suscripciones de Realtime se cargan con `next/dynamic` solo en las pantallas que las usan, nunca en la página de inicio ni en los listados.

## 11. Calidad: usabilidad, accesibilidad, rendimiento y SEO

### 11.1 Usabilidad y accesibilidad

- Objetivo: **WCAG 2.1 nivel AA** (la referencia de la norma EN 301 549 que aplica la Ley 11/2023 de accesibilidad).
- HTML semántico, un único `h1` por página, foco visible, navegación completa con teclado, enlace "Saltar al contenido" y `aria-live` en el chat, las notificaciones y los resultados.
- **Gestión del foco:** al cambiar de paso en el formulario de solicitud, el foco va al título del nuevo paso; la hoja inferior de filtros y los modales atrapan el foco, se cierran con Escape y lo devuelven al botón que los abrió.
- Formularios con `label` visible en cada campo, `autocomplete` correcto y errores en línea, específicos y amables (mensajes de Zod traducidos), ligados al campo con `aria-describedby` y `aria-invalid`.
- La web sigue siendo usable con el texto al 200 % y a 320 px de ancho sin scroll horizontal.
- Estados vacíos útiles ("Aún no tienes solicitudes. Completa tu perfil para aparecer antes"). `error.tsx`, `global-error.tsx` y `not-found.tsx` propios, sin mostrar nunca trazas ni mensajes internos.
- Textos en **español de España**, tono cercano (tú), sin jerga. Formato de moneda y fechas con `Intl` en `es-ES`, zona horaria `Europe/Madrid` (también en los emails).

### 11.2 Rendimiento

- Objetivos de Core Web Vitals en móvil: **LCP ≤ 2,5 s, INP ≤ 200 ms y CLS ≤ 0,1**, y **Lighthouse ≥ 90** en rendimiento, accesibilidad, buenas prácticas y SEO en la home, una sección y un perfil público.
- Server Components por defecto; `"use client"` solo donde haga falta interacción. Presupuesto de JavaScript: la home no debe superar unos 150 kB comprimidos de JS de primera carga.
- Páginas públicas (home, secciones, perfiles) con generación estática o ISR; las privadas, dinámicas. Cuando cambia algo que se ve en una página pública (perfil, reseña, foto aprobada, alta, pausa o baja de un profesional, catálogo), la función correspondiente invalida su caché con `revalidateTag` o `revalidatePath`, para no mostrar datos viejos.
- Imagen LCP de cada página con `priority`; el resto con carga diferida. Formatos AVIF/WebP mediante `next/image`.
- Índices en Postgres para todas las consultas del listado, el autocompletado y el chat (explica cada índice en la migración).

### 11.3 SEO técnico

- `generateMetadata` por página (title y description únicos) para secciones y perfiles públicos de profesionales, pensando en búsquedas como "fontanero en Ciudad Real".
- Páginas de aterrizaje estáticas por sección y tipo de profesional con la ciudad: `/ciudad-real/fontanero`, `/ciudad-real/electricista`, etc., con un texto introductorio útil y los profesionales de esa categoría.
- `app/sitemap.ts` (home, secciones, páginas de aterrizaje y perfiles públicos verificados) y `app/robots.ts` que bloquea `/pro`, `/admin`, `/chat`, `/api`, `/auth`, `/perfil`, `/mis-trabajos` y `/trabajo`. Deja documentada en el README la decisión de permitir o bloquear los rastreadores de IA (GPTBot, ClaudeBot, etc.); por defecto, permitidos en las páginas públicas.
- **URL canónica** en todas las páginas. Las variantes del listado con orden, filtros o página apuntan con `canonical` a la URL limpia de la sección.
- **Datos estructurados JSON-LD:** `Organization` y `WebSite` en la home, `BreadcrumbList` en secciones y perfiles, y en cada perfil público `LocalBusiness` (o el subtipo más adecuado: `Plumber`, `Electrician`, `HVACBusiness`…) con `areaServed` Ciudad Real y `aggregateRating` cuando tenga reseñas.
- Imágenes **Open Graph** generadas con `opengraph-image.tsx` para la home, las secciones y los perfiles.
- Redirección 301 de todas las variantes del dominio (con y sin `www`, `http`) a la canónica, configurada en Vercel.
- Las *preview deployments* y el modo demo envían `X-Robots-Tag: noindex` para que Google no las indexe.

## 12. Base de datos y seguridad

Trata siempre el navegador como un cliente hostil: toda regla de negocio, permiso y cálculo se valida en el servidor **y** en la base de datos.

**Principio clave:** Supabase expone las tablas a través de su Data API (REST). Cualquier usuario puede usar la anon key del navegador para leer o escribir directamente en las tablas sin pasar por las Server Actions. Por eso **toda regla de negocio, permiso, cálculo y transición de estado se aplica también dentro de Postgres** (RLS, permisos por columna, restricciones y triggers). Las Server Actions son una capa más, nunca la única.

### 12.1 Diseño del modelo de datos

- **El modelo de datos está definido en el Anexo A** (diagrama entidad-relación en Mermaid, diccionario de datos, matriz de permisos, máquinas de estado, política de `ON DELETE`, índices, buckets, canales de tiempo real y plazos de conservación). Es la referencia vinculante para las migraciones. **Antes de escribir ninguna migración**, revísalo (fase 0 de la sección 15) y espera mi aprobación. Si un nombre, tipo o regla debe cambiar, propónlo con el motivo; no lo cambies en silencio.
- **Esquemas:** `public` solo con lo que el cliente necesita leer o escribir a través de la Data API; `private` (no expuesto por la Data API) para datos fiscales, originales de moderación, `audit_log`, `email_outbox`, eventos de email, `rate_limits`, contadores de numeración y configuración. A `private` solo acceden el servidor y funciones concretas.
- **Claves primarias UUID** en todas las tablas cuyo identificador aparezca en una URL o en la API (nunca enteros correlativos, que permiten enumerar registros). Los perfiles públicos de profesionales tienen además un **slug único** para el SEO (`juan-m-fontanero-ciudad-real`).
- **`created_at` y `updated_at`** de tipo `timestamptz` en todas las tablas, con un trigger que actualiza `updated_at`. Todo se guarda en UTC; la conversión a `Europe/Madrid` se hace al mostrar.
- **Tablas que no deben faltar** (además de las básicas de la sección 14.2): `disponibilidad` (franjas por profesional, para el filtro de disponibilidad), `profesional_servicios` (tipos de profesional que ofrece y precio orientativo "desde"), `zonas_cobertura` (radio o barrios que cubre), `conversacion_participantes` (con `last_read_at`, para los no leídos, el contador y la regla de "un email por conversación hasta que la abra"), `galeria_fotos` (con estado de moderación), `bloqueos` entre usuarios, `tipos_iva`, `contadores_numeracion` y `configuracion` (comisión, plazos de conservación y versión vigente de cada texto legal, para no depender solo de variables de entorno).
- **Tiempo medio de respuesta:** guarda cuándo responde el profesional por primera vez a cada solicitud y mantén el valor agregado en su perfil con un trigger.
- **La "base" del profesional es su barrio o zona,** nunca la dirección de su casa: la distancia se calcula desde ahí.
- **`ON DELETE` definido de forma explícita en cada clave foránea** (`CASCADE`, `RESTRICT` o `SET NULL`), coherente con la política de eliminación y anonimización de la sección 5. Documenta la decisión de cada una en el diccionario de datos.
- **Restricciones en la base de datos, no solo en Zod:** `NOT NULL` donde corresponda; `CHECK` de puntuación entre 1 y 5, importes mayores o iguales que 0, porcentajes entre 0 y 100 y fechas coherentes; `UNIQUE (trabajo_id)` en reseñas; un **índice único parcial** para que cada solicitud tenga como máximo un presupuesto aceptado; un único consentimiento vigente por usuario, tipo y versión.

### 12.2 Permisos, RLS y estados

- **RLS activada en todas las tablas de los esquemas expuestos, sin excepción. Está prohibido desactivar RLS o usar la `service_role` para resolver un error de permisos:** si una consulta falla por RLS, se corrige la política y se explica por qué.
- **Políticas separadas por operación** (`SELECT`, `INSERT`, `UPDATE`, `DELETE`), siempre con el rol indicado (`TO authenticated` o `TO anon`) y con `WITH CHECK` en `INSERT` y `UPDATE`, para que nadie pueda crear o mover filas a nombre de otro usuario.
- **Columnas protegidas:** un usuario puede editar su propia fila, pero nunca su rol, su estado de verificación, el estado de sus certificados o fotos, su puntuación media, su número de reseñas o de trabajos, ni ningún estado o importe. Aplícalo con `REVOKE UPDATE` sobre la tabla y `GRANT UPDATE (columnas permitidas)` a `authenticated`, o con triggers que rechacen el cambio.
- **El rol no vive en una tabla editable por el usuario:** se guarda en una tabla de roles sin permisos de escritura para `authenticated` y se añade al JWT con el **Custom Access Token Hook** de Supabase. Las políticas lo leen con `(select auth.jwt() ->> 'user_role')`.
- **Máquinas de estado en Postgres:** el estado del trabajo, del pago, de los certificados y de las fotos de galería se valida con un **trigger `BEFORE UPDATE`** que rechaza las transiciones no permitidas y comprueba quién la hace (cliente, profesional, admin o servidor). Las transiciones se hacen mediante funciones que bloquean la fila con `SELECT … FOR UPDATE`, para que dos acciones simultáneas (por ejemplo, cliente y profesional pulsando "hecho" a la vez, o el cron y el usuario) no produzcan estados incoherentes ni cobros duplicados.
- Las vistas usan `security_invoker = true` y **ninguna vista del esquema `public` se une con `auth.users`**. Las funciones `SECURITY DEFINER` solo se usan cuando sea imprescindible, con `SET search_path = ''` y nombres totalmente cualificados, y con un comentario que explique por qué.
- La `service_role` solo se usa en el servidor en cinco sitios: el cron, el webhook de Resend, las tareas de admin, el despachador de la `email_outbox` (que no recibe datos del usuario: solo procesa filas pendientes y resuelve el email del destinatario en el momento del envío; ver Anexo A.1) y el procesador de pagos (cola `private.pago_operaciones` y, en la fase 9, el webhook de Stripe), siempre en un módulo marcado con `import "server-only"`. *(Ampliado de cuatro a cinco en la fase 0, decisión D1 de `docs/fase-0-revision-modelo.md`.)*
- Políticas de Storage por bucket: público solo para las fotos aprobadas de la galería; privado (con URLs firmadas de pocos minutos) para fotos de solicitudes, certificados, seguro y fotos del trabajo terminado.
- Tabla `audit_log` (quién, qué, cuándo, sobre qué registro, valores relevantes antes y después) para los cambios de estado de los trabajos y todas las acciones de admin. Solo se puede insertar, nunca modificar ni borrar.

### 12.3 Dinero y numeración

- **Importes en céntimos** (`bigint`), nunca `float` ni `real`. La conversión a euros se hace solo al mostrar, con `Intl`.
- **Tipo de IVA por partida**, tomado de la tabla `tipos_iva` (21 % general y 10 % para los casos de obras de renovación de vivienda que lo permitan; los criterios exactos los validará un gestor). El total del presupuesto lo calcula la base de datos (columna generada o trigger), nunca el cliente.
- **Cada pago guarda una foto fija** del porcentaje de comisión y de los tipos de IVA aplicados en ese momento. Si cambia `COMISION_PCT` o la configuración, los pagos y recibos anteriores no cambian.
- **IVA de la comisión:** la comisión se calcula sobre el total del trabajo con IVA y se guarda desglosada en base e IVA (21 %, configurable). Si el porcentaje lleva el IVA dentro o se suma aparte lo confirma el gestor, así que el cálculo es configurable, y "Mis cobros" muestra el desglose.
- **Reembolsos parciales:** al resolver una incidencia a favor del cliente o por acuerdo, el admin fija el importe final. Se captura solo ese importe, o se reembolsa la diferencia si ya estaba cobrado, y la comisión se recalcula sobre el importe final. Todo queda en `pago_movimientos` y en `audit_log`.
- **Presupuestos versionados e inmutables:** una vez enviado, un presupuesto no se edita; si el profesional lo cambia, se crea una versión nueva y la anterior queda sustituida. Un presupuesto aceptado y un recibo emitido no se pueden modificar ni borrar (trigger que lo impide).
- **Numeración:** el código de ticket puede usar una secuencia. Los **números de recibo** usan la tabla `contadores_numeracion` (serie y año, con bloqueo de fila), porque las secuencias de Postgres dejan huecos si una transacción falla y no se reinician cada año; así, si los recibos pasan a ser facturas, la numeración ya será correlativa y sin huecos.
- La captura del pago es **idempotente** (clave de idempotencia por trabajo): repetirla no cobra dos veces.

### 12.4 Rendimiento de la base de datos y tiempo real

- **RLS rápida:** índice en cada columna que usen las políticas y en **cada clave foránea**; llamadas envueltas en subconsultas (`(select auth.uid())`, `(select auth.jwt())`) para que se evalúen una vez por consulta y no una vez por fila. Además del RLS, las consultas de la aplicación filtran explícitamente por el usuario.
- **Búsqueda sin tildes:** `unaccent` no es `IMMUTABLE`, así que crea una función envoltorio inmutable y úsala en un índice GIN con `pg_trgm` sobre las palabras clave.
- **Procesado de colas:** el envío y reintento de la `email_outbox` y las tareas del cron toman las filas con `FOR UPDATE SKIP LOCKED`, para que dos ejecuciones no procesen la misma fila.
- **Realtime:** añade a la publicación `supabase_realtime` solo las tablas que lo necesiten y nunca tablas con datos privados. Para el chat, el indicador "escribiendo…" y las notificaciones usa **Broadcast en canales privados**, autorizados con políticas RLS sobre `realtime.messages`, en lugar de escuchar cambios de tablas.
- **Contadores y agregados** (puntuación media, número de reseñas, de trabajos y tiempo medio de respuesta) mantenidos con triggers, nunca calculados en cada listado.

### 12.5 Operación de la base de datos

- **Migraciones solo hacia delante:** nunca se edita una migración ya aplicada; cualquier cambio es una migración nueva. Además, cada migración es **compatible con la versión anterior del código**: primero se añade lo nuevo, se despliega el código que lo usa y en una migración posterior se elimina lo viejo. Así, volver atrás un despliegue en Vercel no rompe nada. La semilla de demostración va separada de los datos que necesitan los tests.
- **Linter de Supabase en CI:** ejecuta `supabase db advisors` contra la base de datos de CI y haz que falle ante cualquier aviso de seguridad de nivel ERROR o WARN (o justifícalo en el README si alguno es un falso positivo).
- **Tipos sincronizados:** CI regenera los tipos con `supabase gen types typescript` y falla si hay diferencias con los commiteados (`git diff --exit-code`).
- **Plan gratuito:** 500 MB de base de datos y 1 GB de archivos por proyecto y sin copias de seguridad automáticas. Las imágenes van siempre a Storage, nunca a la base de datos; los datos caducados se purgan con el cron; y una GitHub Action diaria hace `pg_dump` de producción, lo **cifra** (por ejemplo con `age` o GPG) y lo guarda fuera de Supabase (por ejemplo, en Cloudflare R2) con una retención de 30 días. Mientras no exista el proyecto de producción, la Action comprueba si están los secretos `SUPABASE_DB_URL` y `BACKUP_PUBLIC_KEY` y, si faltan, termina en verde con un aviso en el resumen (no copia staging, que no tiene datos reales).
  - **`pg_dump` no copia los archivos de Storage:** la misma Action sincroniza, cifrados, los buckets privados con valor legal o difíciles de recuperar (`documentos-pro` y `trabajos`).
  - Una vez al mes, la Action hace una **prueba de restauración**: carga la última copia en una base de datos temporal dentro de la propia Action y comprueba que las tablas principales tienen datos. Nunca se carga en staging, que no debe contener datos reales. Añade en `/admin` el tamaño actual de la base de datos y una alerta cuando supere el 70 % del límite.

### 12.6 Aplicación

- **Cabeceras HTTP de seguridad** en `next.config` o `proxy.ts`: `Content-Security-Policy` estricta (`default-src 'self'`, `object-src 'none'`, `base-uri 'none'`, `frame-ancestors 'none'`, con `connect-src` limitado a Supabase —incluido `wss:` para Realtime—, Sentry y Turnstile, y `frame-src` solo para Turnstile), `Strict-Transport-Security: max-age=63072000; includeSubDomains`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` y `Permissions-Policy` que desactive cámara, micrófono y geolocalización si no se usan. Si una CSP con `nonce` obliga a renderizar de forma dinámica las páginas públicas, úsala en las rutas privadas y una CSP sin `nonce` (con hashes) en las estáticas, y explica la decisión.
- **Límite de peticiones** en: registro, login, recuperación de contraseña, reenvío de emails, creación de solicitudes, envío de mensajes, envío de presupuestos, reportes, autocompletado y subida de archivos. Al superarlo, mensaje amable y respuesta 429.
- **Turnstile** en registro, login, recuperación, reenvío de email y en el envío de solicitudes sin cuenta, validado siempre en el servidor.
- **Subidas:** solo JPEG, PNG, WebP y PDF (certificados), con el tipo comprobado por el contenido del archivo y no solo por la extensión, tamaño máximo definido, nombres de archivo generados por el servidor (UUID) y eliminación de EXIF en todas las imágenes.
- `proxy.ts` protege las rutas privadas por rol, por email confirmado, por consentimiento de avisos y, en `/admin`, por MFA (`aal2`). Las Server Actions repiten las comprobaciones, porque el proxy no es suficiente por sí solo.
- Todo texto de usuario se renderiza como texto; prohibido `dangerouslySetInnerHTML` con contenido de usuarios. Validación de todas las entradas en el servidor con Zod, incluidos límites de longitud.
- Cookies de sesión `HttpOnly`, `Secure` y `SameSite=Lax` (las que gestiona `@supabase/ssr`).
- **Sesiones:**
  - Caducidad del JWT acortada (por ejemplo, 15 minutos), para que los claims de rol y estado no queden obsoletos mucho tiempo.
  - Al cambiar la contraseña se cierran las demás sesiones (`signOut({ scope: 'others' })`).
  - Al suspender una cuenta o darla de baja, además de marcarla en la base de datos (que las funciones comprueban siempre), se bloquea en Supabase Auth (`ban_duration`) para que no pueda renovar la sesión.
- **Imágenes subidas:** `sharp` con `limitInputPixels` y un máximo de píxeles, para que una imagen preparada para ocupar mucha memoria al descomprimirse no tumbe la función.
- **`/.well-known/security.txt`** con un email para avisar de vulnerabilidades y su fecha de caducidad.
- **`/api/salud`** para el monitor de disponibilidad: responde 200 si la base de datos contesta, sin exponer versiones ni detalles internos.
- Los errores se registran en Sentry con contexto, pero al usuario solo se le muestra un mensaje genérico y un identificador del error.

### 12.7 Secretos y dependencias

- Todos los secretos en variables de entorno de Vercel, separados por entorno (producción, preview, desarrollo). `.env*` en `.gitignore`; solo se commitea `.env.example` sin valores.
- **Custodia de `DATA_ENCRYPTION_KEY`:** si se pierde, los datos cifrados (NIF, IBAN y datos de DAC7) son irrecuperables. Se guarda también en un gestor de contraseñas fuera de Vercel, nunca junto a las copias de la base de datos. El README documenta la rotación: crear la clave nueva con la versión siguiente, volver a cifrar las filas con un script (`pnpm datos:rotar-clave`) y retirar la antigua.
- **GitHub Actions fijadas por SHA** (no por etiqueta) y con permisos mínimos (`permissions:` explícito en cada workflow).
- Ninguna variable `NEXT_PUBLIC_` contiene un secreto. Añade un script `pnpm check:secrets` que, tras el build, busque en `.next/static` patrones de claves (`sb_secret_`, `service_role`, `re_`, `sk_`, `whsec_`, el valor de `CRON_SECRET`…) y falle si encuentra alguno.
- Dependencias mínimas y conocidas; antes de añadir una, justifícala. `pnpm audit` en CI y Dependabot activado.

## 13. Legal y protección de datos (España)

Los textos legales serán **provisionales y marcados claramente para que los revise un abogado**, pero la estructura y los mecanismos deben estar completos:

- **Cuatro páginas separadas**, enlazadas desde el pie de todas las páginas y de todos los emails: `/aviso-legal` (LSSI-CE, artículo 10: titular, NIF, domicilio, email de contacto y datos registrales), `/privacidad` (RGPD, artículo 13), `/cookies` y `/condiciones` (condiciones de uso para clientes y profesionales, con la comisión, las reglas de las reseñas, la política de desvío de clientes y el procedimiento de incidencias y reclamaciones).
- **Cookies:** en el MVP solo cookies técnicas (sesión de Supabase, Turnstile), así que no hace falta banner; la página `/cookies` lo explica y lista cada una, incluido lo que se guarda en `localStorage` (el borrador de la solicitud y el barrio elegido). Deja preparado un componente de banner con las opciones **aceptar, rechazar y configurar** con el mismo peso visual, que no cargue ningún script de analítica ni publicidad antes del consentimiento, para activarlo cuando se añada analítica con cookies.
- **Primera capa informativa** del RGPD junto a cada formulario que recoja datos personales (registro, solicitud, alta de profesional, perfil), con enlace a `/privacidad`.
- La política de privacidad debe mencionar, como mínimo: los proveedores que tratan datos (Supabase, Vercel, Resend, Cloudflare, Sentry) y su región, el filtrado automático de los mensajes para detectar datos de contacto y la conservación de los originales, los plazos de conservación de cada tipo de dato y cómo ejercer los derechos (incluida la exportación desde "Mi perfil").
- **Plazos de conservación** en una tabla de configuración y aplicados por el cron: borradores sin confirmar (7 días), originales de moderación (12 meses), `email_outbox` (12 meses), dirección exacta compartida en un trabajo (12 meses desde su cierre), notificaciones (12 meses), cuentas eliminadas (anonimización inmediata y borrado de Auth en menos de 24 h), datos fiscales y de pagos (el plazo legal que indique el abogado). La tabla completa está en el Anexo A.9.
- **Transparencia del marketplace:** página "¿Cómo ordenamos los resultados?" con los criterios de "Recomendados", y explicación de cómo se verifican las reseñas (solo de trabajos pagados en la web).
- **Transferencias internacionales:** la política de privacidad no puede decir que no las hay. Los datos están en la región de la UE donde se puede (Supabase, funciones de Vercel, Sentry y Resend), pero Vercel, Resend, Cloudflare y Sentry son empresas de EE. UU. La política lo indica y se apoya en el Marco de Privacidad de Datos UE-EE. UU. y en las cláusulas contractuales tipo de sus contratos de encargado.
- **Documentación RGPD** en `docs/rgpd/`, como plantillas que completa el responsable:
  - registro de actividades de tratamiento;
  - lista de encargados del tratamiento con enlace a sus contratos (DPA);
  - **protocolo de brechas de seguridad**: cómo se detectan, quién decide, notificación a la AEPD en 72 horas cuando proceda y aviso a los afectados.
- **Información al consumidor en el marketplace (Directiva Ómnibus y Ley General para la Defensa de los Consumidores):** en el perfil, en el presupuesto y en las condiciones se informa de que el profesional es un empresario, de que el contrato del servicio es con él y de quién responde de qué.
- **Derecho de desistimiento:** al aceptar un presupuesto, el cliente puede pedir expresamente que el servicio empiece antes de que acaben los 14 días de desistimiento, reconociendo que lo pierde cuando el trabajo esté completo. Es una casilla sin marcar, guardada en `consentimientos` con la versión del texto, con la excepción de las reparaciones urgentes que pide el propio cliente (urgencia "Hoy"). **Pendiente de validar por el abogado.**
- **Ley de Servicios Digitales (DSA)**, que se aplica desde el lanzamiento aunque la empresa sea pequeña:
  - enlace "Denunciar" en perfiles, reseñas y fotos, accesible sin cuenta;
  - un **punto de contacto único** (email) en el aviso legal;
  - explicación de la moderación en las condiciones;
  - una **declaración de motivos** al usuario cada vez que se retira su contenido, se rechaza una foto o se suspende su cuenta, por email y en la web, con cómo recurrir. Se guarda en `decisiones_moderacion`.
- **Mayoría de edad:** solo pueden registrarse mayores de 18 años (declaración en el registro y en el primer acceso con Google).
- **DAC7 (modelo 238):** la plataforma debe comunicar cada año a Hacienda los datos de los profesionales y lo que han cobrado por trimestre (servicios personales).
  - Datos que se recogen en el alta: nombre o razón social, NIF, domicilio, fecha y lugar de nacimiento e IBAN. Se cifran como el NIF.
  - `/admin` exporta un CSV por profesional y trimestre con la contraprestación, las comisiones y el número de trabajos.
  - El README recuerda el alta en el registro de operadores de plataforma (modelo 040).
  - La política de privacidad informa a los profesionales de esta comunicación.
- **Facturas:**
  - El recibo de webServicios no es una factura, y lo dice.
  - La factura del servicio la emite el profesional; puede subirla al trabajo en PDF y el cliente la descarga.
  - webServicios factura su comisión al profesional con IVA. Mientras no haya un software de facturación conforme a Verifactu, `/admin` genera un resumen mensual por profesional para que lo facture la gestoría.
  - Si la plataforma actúa como comisionista en nombre propio o en nombre ajeno lo decide el gestor, porque cambia el IVA: déjalo configurable y documentado.
- **Declaración de accesibilidad** en `/accesibilidad`: nivel de cumplimiento, limitaciones conocidas y contacto para avisar de barreras.
- **Lista de espera y soporte:** los formularios "Avísame cuando haya" y `/contacto` llevan su primera capa informativa. El email de la lista de espera solo se usa para avisar de esa zona o sección, y se borra al avisar o a los 12 meses.

## 14. Alcance del MVP y entregable

Es un MVP real y desplegable, con datos de ejemplo cargados por la semilla.

1. **Explica primero**, en pocas líneas, las decisiones clave de diseño, de arquitectura de información y de arquitectura técnica (por qué Supabase y Resend, cómo protege RLS los datos privados, cómo funcionan los tickets y el envío fiable de emails, el tiempo real, el cron, la estrategia de CSP y de límite de peticiones, el cifrado de NIF e IBAN, y por qué las reglas de negocio viven también en Postgres).
2. **Modelo de datos:** el del Anexo A, una vez revisado y aprobado en la fase 0; después, migraciones completas (esquemas `public` y `private`, enums, tablas, claves foráneas con `ON DELETE` explícito, restricciones, índices, permisos por columna, funciones, triggers y políticas RLS) para, como mínimo: perfiles (público y privado), roles, profesionales, datos fiscales (cifrados), secciones, tipos de profesional, palabras clave, `profesional_servicios`, `zonas_cobertura`, `disponibilidad`, certificados, `galeria_fotos`, barrios (con latitud y longitud), direcciones, solicitudes, **tickets**, conversaciones, `conversacion_participantes`, mensajes, presupuestos (versionados) y sus partidas, `tipos_iva`, trabajos, confirmaciones, pagos y recibos, `contadores_numeracion`, reseñas, notificaciones, **consentimientos**, **email_outbox**, **eventos de email**, incidencias, reportes, `bloqueos`, detecciones del filtro, moderación, **audit_log**, **rate_limits** (si se usa Postgres) y `configuracion` (incluidos los plazos de conservación). Usa triggers para mantener actualizados la puntuación media, el número de reseñas, el número de trabajos y el tiempo medio de respuesta de cada profesional, una secuencia para los códigos de ticket y la tabla de contadores para los números de recibo.
3. **Rutas del App Router:**
   - Públicas y cliente: `/`, `/seccion/[slug]`, `/ciudad-real/[tipo]`, `/profesional/[slug]`, `/como-ordenamos`, `/solicitud/nueva?pro=[id]`, `/chat/[id]`, `/mis-trabajos`, `/trabajo/[ticket]`, `/trabajo/[ticket]/recibo` (PDF), `/perfil`, `/perfil/notificaciones`, `/perfil/mis-datos`, `/ayuda` (preguntas frecuentes de clientes y profesionales), `/contacto` (formulario de soporte con Turnstile y límite de peticiones, que crea una consulta visible en `/admin`) y `/denunciar` (formulario de denuncia de contenido, accesible sin cuenta).
   - Cuenta: `/login`, `/registro`, `/verifica-tu-email`, `/auth/confirmar`, `/auth/callback`, `/recuperar`, `/nueva-contrasena`, `/bienvenida/avisos`.
   - Legales: `/aviso-legal`, `/privacidad`, `/cookies`, `/condiciones`, `/accesibilidad`.
   - Profesional: `/pro/alta`, `/pro/panel`, `/pro/notificaciones`, `/pro/solicitudes`, `/pro/chat/[id]`, `/pro/presupuesto/[id]`, `/pro/trabajos`, `/pro/cobros`, `/pro/perfil`, `/pro/disponibilidad`, `/pro/verificacion`.
   - Admin: `/admin` (identidades y certificados, moderación de fotos y respuestas a reseñas, denuncias y reportes, incidencias y reembolsos, usuarios y suspensiones, catálogo, soporte, registro de emails, registro de auditoría, métricas y exportación DAC7) y `/admin/mfa`.
   - SEO y otros: `/sitemap.xml` y `/robots.txt` (generados con `sitemap.ts` y `robots.ts`), `/manifest.webmanifest` y `/.well-known/security.txt`.
   - API: `/api/cron/tareas` (confirmaciones a las 72 h, solicitudes sin respuesta, recordatorios, caducidad de certificados, reintento de emails y purga según los plazos de conservación, protegida con `CRON_SECRET`), `/api/salud`, `/api/webhooks/resend` y, en la fase 9, `/api/webhooks/stripe`.
4. **Modo demo:** un selector visible "Ver como cliente / Ver como profesional" (solo cuando `NEXT_PUBLIC_DEMO_MODE=true`, y nunca activable en el entorno de producción: el build falla si `VERCEL_ENV=production` y el modo demo está activado) que inicia sesión con dos cuentas de demostración creadas por la semilla (una clienta de Ciudad Real y un fontanero), ya confirmadas y con los avisos aceptados, para probar los dos lados del mismo trabajo en dos pestañas. En modo demo los emails van al buzón de pruebas y además se pueden ver en una bandeja "Emails enviados" dentro de la propia web.
5. **El flujo completo debe funcionar de principio a fin** con un caso de ejemplo: una clienta de Ciudad Real se registra con email, confirma la cuenta, activa los avisos, tiene una fuga en el baño, elige a un fontanero y envía la solicitud; el profesional recibe el email del ticket y responde con un presupuesto desde el formulario; la clienta lo acepta; ambos marcan el trabajo como hecho; se simula el cobro con el desglose de la comisión del 10 %; los dos reciben su recibo por email; y la clienta deja una reseña.
6. **Semilla realista** (`supabase/seed.sql`): al menos 3 profesionales por sección (36 en total), barrios de Ciudad Real (Centro, Larache, Los Ángeles, Valverde, Pío XII, Puerta de Toledo) y los municipios de Miguelturra y Poblete con coordenadas aproximadas, códigos de invitación para la beta cerrada, distancias, puntuaciones, reseñas, certificados verificados donde corresponda, precios en euros y un usuario admin con MFA pendiente de configurar. La semilla nunca se ejecuta contra producción.
7. **Despliegue:** un `README.md` con los pasos exactos y un `.env.example`:
   - Crear el proyecto en Vercel desde el repositorio de GitHub, con las funciones en región UE.
   - Proyectos de Supabase en región UE: el de staging ya existe (`zcvdjqvafrctgfapcjmb`); el de producción se crea antes del lanzamiento público. Los dos se añaden desde el Vercel Marketplace (o se enlazan) y cada uno se asigna a su entorno de Vercel: staging a Preview y Development, y producción a Production.
   - Aplicar migraciones con la CLI de Supabase en los dos proyectos, la semilla solo en staging, y crear los buckets de Storage con sus políticas.
   - **Google:** crear el cliente OAuth en Google Cloud Console (pantalla de consentimiento, orígenes autorizados y la URL de retorno de Supabase) y activar el proveedor en Supabase.
   - **Resend:** crear la cuenta, verificar [DOMINIO] (registros SPF, DKIM y DMARC), crear la API key, configurar Resend como SMTP de Supabase Auth, cargar las plantillas de confirmación y recuperación en español, y dar de alta el webhook.
   - **Cloudflare Turnstile:** crear el widget, activar la protección CAPTCHA en Supabase Auth con la clave secreta y configurar la clave pública.
   - **Sentry:** crear el proyecto y configurar el DSN y la subida de source maps.
   - Configurar `CRON_SECRET`, `COMISION_PCT`, `NEXT_PUBLIC_DEMO_MODE`, `NEXT_PUBLIC_SITE_URL`, `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, `EMAIL_FROM`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`, `SENTRY_DSN`, `DATA_ENCRYPTION_KEY` (32 bytes en base64), `RATE_LIMIT_SECRET` (para el HMAC de las IP en el límite de peticiones), `SERVER_RPC_SECRET` (firma del servidor en las RPC anónimas que escriben; se carga también en `private.configuracion`, ver `docs/modelo-datos.md`), `PAGOS_PROVEEDOR` (`simulado` o `stripe`), `BETA_CERRADA` y, en la fase 9, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` y `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`. Las claves de Supabase son las nuevas (publishable y secret).
   - Configurar las URLs de redirección de Supabase Auth para el dominio de producción, las *preview deployments* y `localhost`.
   - Configurar el dominio canónico y las redirecciones 301 en Vercel. Dar de alta la web en Google Search Console y enviar el sitemap.
   - Avisar de las limitaciones del plan gratuito de Supabase (500 MB de base de datos, el proyecto se pausa tras una semana sin actividad y no hay copias de seguridad automáticas) y qué hacer antes del lanzamiento (plan de pago, o como mínimo la copia diaria cifrada de la sección 12.5).
   - **Checklist de lanzamiento público**, que debe estar completa antes de abrir la web al público:
     - planes de pago de la sección 0 (Vercel Pro y Resend Pro como mínimo);
     - fase 9 terminada (pagos reales);
     - alta en el registro de operadores de plataforma (modelo 040);
     - contratos de encargado aceptados;
     - textos legales revisados por el abogado y cálculo de la comisión validado por el gestor;
     - monitores de disponibilidad y de cron activos;
     - prueba de restauración de la copia superada;
     - `DATA_ENCRYPTION_KEY` guardada en el gestor de contraseñas;
     - *Ignored Build Step* de producción retirado en Vercel y cron de `vercel.json` comprobado en el panel de Vercel (Settings → Cron Jobs).
   - Configurar la copia de seguridad: el secreto `SUPABASE_DB_URL` de producción y la clave pública de cifrado (`BACKUP_PUBLIC_KEY`) en los secretos de GitHub, el destino de las copias y cómo restaurar una copia en un proyecto nuevo de Supabase en caso de desastre (nunca en staging, que no debe contener datos reales).
   - Desarrollo local con `supabase start` y cómo ver los emails en el buzón de pruebas.
8. **Al final**, lista:
   - Los componentes reutilizables (botón, chip, tarjeta de profesional, insignia, estrellas, burbuja de chat, tarjeta de presupuesto, línea de tiempo, notificación, hoja inferior, paso del formulario, tarjeta de ticket, banner de cookies, plantilla base de email) con sus props y variantes.
   - Una **checklist de revisión manual antes de producción** (seguridad, RLS, legal, accesibilidad).
   - Los siguientes pasos después de la fase 9:
     - facturación automática con un software conforme a Verifactu (obligatorio desde el 1 de enero de 2027 para sociedades y desde el 1 de julio de 2027 para autónomos, salvo un nuevo aplazamiento);
     - visitas de valoración de pago;
     - llamadas enmascaradas;
     - notificaciones push o WhatsApp;
     - analítica;
     - varios roles por cuenta;
     - lo que indique el abogado sobre el Reglamento P2B.

## 15. Desarrollo por fases con tests

Desarrolla el proyecto en las fases siguientes, **en este orden**. Cada fase termina con sus tests. **No pases a la siguiente fase hasta que todo esté en verde.**

**Al cerrar cada fase:**
- Ejecuta `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`, `pnpm audit --prod` y `pnpm check:secrets`, más los tests específicos de la fase.
- Si puedes ejecutar comandos, hazlo, corrige lo que falle y muéstrame el resultado.
- Si no puedes, dame los comandos exactos y espera a que te pegue la salida antes de seguir.
- Termina cada fase con un resumen breve: qué se ha hecho, qué tests pasan, qué queda pendiente y **cualquier riesgo de seguridad o de datos que hayas detectado**.
- Para y espera a que escriba "continúa".
- No dejes funciones a medias ni comentarios tipo "implementar aquí".

| Fase | Contenido | Tests al terminar |
|---|---|---|
| **0. Revisión del modelo de datos** | Revisa el **Anexo A** contra todo el prompt e **intégrale los cambios de la v5 listados en A.12**: tablas o columnas que falten para alguna pantalla, email o test; permisos demasiado amplios; transiciones de estado imposibles o sin dueño; claves foráneas sin índice; riesgos de RLS, de concurrencia o de datos personales; incompatibilidades con Supabase o con el plan gratuito. Entrega una lista de cambios propuestos (cada uno con su motivo) y el diagrama ER actualizado si cambia algo. **Sin código todavía** | No hay tests: **para y espera a que apruebe el modelo** antes de escribir ninguna migración |
| **1a. Proyecto e infraestructura** | Proyecto Next.js 16, TypeScript estricto, Tailwind con tokens, ESLint, Vitest, Playwright, GitHub Actions (typecheck, lint, test, build, audit y `check:secrets`, con acciones fijadas por SHA, y la copia de seguridad diaria de base de datos y Storage), Dependabot, Sentry (región UE) con monitor de cron, `/api/salud`, cliente de Supabase con las claves nuevas, `proxy.ts` con las cabeceras de seguridad, `vercel.json`, `.env.example`, `check:secrets`, iconos y manifest, banner de beta y comprobación de `PAGOS_PROVEEDOR` en el build | El build y la CI pasan; las cabeceras de seguridad están presentes en la respuesta; `check:secrets` detecta una clave `sb_secret_` plantada a propósito en un build de prueba; `/api/salud` responde sin exponer detalles; el build falla con `VERCEL_ENV=production` y `PAGOS_PROVEEDOR=simulado` si no está `BETA_CERRADA=true` |
| **1b. Base de datos** | `supabase db advisors` y comprobación de tipos en CI, todas las migraciones del modelo aprobado (esquemas, restricciones, permisos por columna, triggers de estado, RLS), Custom Access Token Hook para el rol, `audit_log`, políticas de Storage, tipos generados | Las migraciones se aplican desde cero sin errores; **test que falla si alguna tabla de un esquema expuesto no tiene RLS activada**; test de que las vistas tienen `security_invoker` y no usan `auth.users`, y de que las funciones `SECURITY DEFINER` tienen `search_path` fijado; test de que el esquema `private` no es accesible con la anon key; test de que todas las claves foráneas tienen índice; tests de RLS (un cliente no lee los datos privados de otro, un profesional no ve la dirección antes de la aceptación, nadie lee la `email_outbox` ajena, `audit_log` no se puede modificar); **tests de ataque directo a la API REST con la anon key y la sesión de un usuario normal**: no puede cambiarse el rol, ni marcarse como verificado, ni modificar su puntuación o contadores, ni insertar filas a nombre de otro, ni saltarse estados con un `UPDATE` directo; las restricciones `CHECK` y `UNIQUE` rechazan datos no válidos; tests de las políticas de cada bucket; `supabase db advisors` sin avisos de seguridad; `build` correcto |
| **2. Cuentas y consentimiento** | Registro con confirmación por email, Turnstile, primera capa informativa y aceptación de condiciones, email de bienvenida, Google OAuth, recuperación de contraseña, pantalla obligatoria de avisos, tabla de consentimientos, `proxy.ts` por rol, email confirmado y consentimiento, MFA de admin, validación de redirecciones, límite de peticiones en las rutas de cuenta | E2E: registro, el email llega al buzón de pruebas, el enlace confirma la cuenta, sin aceptar los avisos se redirige siempre a `/bienvenida/avisos`, al aceptarlos se entra; enlace caducado; Google simulado en test; un admin sin `aal2` no entra en `/admin`; unitarios: la validación de redirecciones rechaza `https://evil.com`, `//evil.com` y `/\evil.com`; el límite de peticiones devuelve 429; validaciones de Zod; **una cuenta con contraseña sin confirmar no se vincula al entrar con Google con el mismo email**; al cambiar la contraseña se cierran las demás sesiones; una cuenta suspendida no puede renovar la sesión; sin la declaración de mayoría de edad no se completa el registro |
| **3. Emails y tickets** | `EmailProvider` (Resend y test), plantillas React Email de todos los eventos, `email_outbox` con idempotencia y reintentos, códigos de ticket y recibo, hilos por cabeceras, `List-Unsubscribe`, webhook de Resend | Unitarios: cada plantilla se renderiza con datos de ejemplo y no contiene datos de contacto ni HTML sin escapar; la misma clave de idempotencia no envía dos veces; un fallo se reintenta como máximo 3 veces; el código de ticket es único y correlativo; el webhook rechaza firmas no válidas; snapshot del HTML de cada email |
| **4. Catálogo y SEO** | Inicio, buscador con autocompletado, secciones, páginas de aterrizaje por ciudad, listado con orden y filtros, "¿Cómo ordenamos?", distancia, perfil público, `sitemap.ts`, `robots.ts`, canonical, JSON-LD, imágenes Open Graph, `noindex` en previews y en páginas sin profesionales, selector de barrio y municipio, lista de espera, modo vacaciones en el listado, "Denunciar" sin cuenta, invalidación de caché al cambiar datos públicos, semilla (con Miguelturra y Poblete) | Unitarios de Haversine y del orden "Recomendados"; E2E: "grifo" sugiere Fontanero, los filtros cambian los resultados y la URL, los profesionales sin certificado verificado no aparecen en oficios con habilitación; el canonical de una URL con filtros apunta a la sección limpia; el JSON-LD de un perfil es válido; `robots.txt` bloquea las rutas privadas; el sitemap no incluye rutas privadas ni páginas sin profesionales; sin barrio elegido no se ordena por distancia; un profesional en modo vacaciones no aparece; al aprobar una foto o publicarse una reseña, la página pública se actualiza |
| **5. Solicitud, chat y filtro de contacto** | Formulario por pasos con borrador sin cuenta, Turnstile, envío tras confirmar el email, subida de fotos sin EXIF, chat en tiempo real, "escribiendo…", filtro de contacto en cliente, servidor y emails, límite de peticiones en solicitudes y mensajes, reportes, fotos en el chat, recordatorio y caducidad de solicitudes sin respuesta, "Enviar a otro profesional" | Los 20+ casos del filtro, ejecutados contra la función TypeScript (Vitest) **y** contra el trigger SQL (pgTAP) con el mismo fichero de casos; un `INSERT` directo por la API REST con un teléfono se guarda oculto y deja el original en `private.moderacion_originales`; un test de rendimiento con una entrada larga maliciosa (sin ReDoS); una imagen con GPS se guarda sin EXIF; un archivo con extensión `.jpg` que no es una imagen se rechaza; E2E: solicitud sin cuenta, registro, confirmación y envío automático; el mensaje con un teléfono llega oculto a la otra pestaña; se generan los emails de solicitud enviada y nueva solicitud con el mismo ticket; superar el límite de mensajes devuelve el aviso; una foto del chat se guarda sin EXIF y solo la ven los participantes; una imagen con dimensiones enormes se rechaza sin tumbar la función; a las 48 h sin respuesta el trabajo pasa a `sin_respuesta` y el cliente puede reenviar la solicitud a otro profesional con un clic |
| **6. Presupuesto, pago y cierre** | Formulario de presupuesto, visita de valoración, tarjeta en el chat, aceptar o rechazar (con la casilla de desistimiento y el aviso de que el contrato es con el profesional), pago simulado, dirección compartida, cambio de fecha, presupuesto adicional, cancelaciones, doble confirmación, cron, reembolsos parciales, recibos en PDF, comisión con su IVA, reseña y respuesta del profesional | Unitarios: cálculo de IVA por partida, total y comisión en céntimos sin errores de redondeo; un total manipulado desde el cliente se ignora y se recalcula en la base de datos; un presupuesto aceptado y un recibo emitido no se pueden modificar; cambiar `COMISION_PCT` no altera los recibos anteriores; los números de recibo son correlativos y sin huecos aunque una transacción falle; **concurrencia**: cliente y profesional confirmando a la vez, o el cron y el cliente a la vez, producen un único cobro y un estado coherente; repetir la captura no cobra dos veces; transiciones de estado no permitidas rechazadas y registradas en `audit_log`; confirmación automática a las 72 h con el cron; el cron rechaza peticiones sin `CRON_SECRET`; reseña imposible sin pago. **E2E del flujo completo de la sección 14.5**, comprobando cada email del hilo del ticket. Además: un presupuesto adicional sin aceptar no se cobra; la dirección compartida para una visita deja de verse si no se acepta ningún presupuesto; un cambio de fecha solo se aplica si la otra parte lo acepta; un reembolso parcial recalcula la comisión; el profesional solo puede responder una vez a cada reseña; el recibo en PDF dice que no es una factura |
| **7. Panel profesional, perfil y admin** | Panel, notificaciones, solicitudes, trabajos activos, cobros, verificación de certificados, alta del profesional, cifrado de NIF e IBAN, exportación de datos, eliminación de cuenta, admin con certificados, moderación de fotos, reportes, incidencias, registro de emails y de auditoría, purga por plazos de conservación, verificación de identidad, disponibilidad y modo vacaciones, suspensión de cualquier usuario con declaración de motivos, gestión del catálogo, consultas de soporte, métricas del negocio, exportación DAC7 y resumen mensual de comisiones | E2E: el profesional ve la notificación en tiempo real y por email; "Mis cobros" cuadra bruto, comisión y neto; solo el admin con MFA entra en `/admin`; aviso de certificado a punto de caducar; una foto de galería no es pública hasta que se aprueba; unitarios: NIF e IBAN no se guardan en claro en la base de datos; la exportación incluye todos los datos del usuario y ninguno de otro; al eliminar una cuenta los datos personales desaparecen y las reseñas quedan como "Usuario eliminado"; el cron purga lo caducado; al suspender una cuenta o retirar contenido se envía la declaración de motivos; la foto del DNI se borra tras la decisión; la exportación DAC7 cuadra con los pagos del trimestre; las métricas no exponen datos personales; los datos de DAC7 no se guardan en claro |
| **8. Pulido, auditoría y despliegue** | Animaciones con carga diferida, modo oscuro, accesibilidad, páginas legales (incluida `/accesibilidad`), `/ayuda` y `/contacto`, `security.txt`, documentación RGPD en `docs/rgpd/`, banner de cookies preparado, modo demo con bandeja de emails, estados vacíos, README con la checklist de lanzamiento | Auditoría con axe en Playwright sin errores graves ni serios; comprobación móvil a 375 px, a 320 px y con texto al 200 %; navegación completa con teclado del flujo de solicitud; reducción de movimiento; **Lighthouse móvil ≥ 90** en las cuatro categorías y Core Web Vitals dentro de los objetivos en home, sección y perfil; cabeceras con nota A en securityheaders.com sobre la preview; `check:secrets` limpio; el modo demo no se puede activar en producción; toda la batería de tests en verde; con mi visto bueno, montaje de la demo de la sección 16 (proyecto de Vercel y rama `staging`) y prueba del flujo completo contra ella. **Para terminar, haz una revisión de seguridad como si fueras un pentester** siguiendo el OWASP Top 10:2025 (control de acceso, configuración, dependencias, criptografía, inyección, diseño, autenticación, integridad, registro y manejo de errores), y entrégame una tabla con cada punto, el resultado y lo que has corregido. Por último, repasa la checklist de lanzamiento del README y dime qué queda pendiente que dependa de mí (planes de pago, abogado, gestor, modelo 040) |
| **9. Pagos reales con Stripe Connect** (obligatoria antes del lanzamiento público) | Implementación `stripe` de `PaymentProvider` con **Stripe Connect**: cuentas Express para los profesionales, de forma que Stripe se encarga de su verificación de identidad y de su IBAN (los IBAN propios dejan de guardarse). Como una autorización de tarjeta caduca a los 7 días, el cobro se hace al aceptar el presupuesto y los fondos quedan retenidos en la plataforma hasta la doble confirmación (cargos y transferencias separados), con la comisión como el importe que se queda la plataforma. El presupuesto adicional es un cargo aparte, y los reembolsos totales y parciales van por la API de Stripe. Pago con Stripe Elements o Checkout, sin que ningún dato de tarjeta pase por nuestros servidores. Webhook `/api/webhooks/stripe` verificado con su firma e idempotente. Antes de programar, revisa en la documentación actual de Stripe los plazos máximos de retención de fondos, los contracargos y las responsabilidades de la plataforma, y explícame las alternativas si algo no encaja. Al terminar, quita el banner de beta y el requisito `BETA_CERRADA` | Con las claves de test de Stripe y Stripe CLI: flujo completo de la sección 14.5 con un cobro en modo test; repetir un webhook no duplica nada; una firma no válida se rechaza; reembolso parcial; un profesional sin la cuenta de Stripe verificada no puede recibir solicitudes; los movimientos de `pago_movimientos` cuadran con Stripe; ningún dato de tarjeta llega a nuestros servidores ni a los logs |

Si algo es ambiguo, elige la opción que haga que un cliente de Ciudad Real pida un presupuesto en menos de 60 segundos desde el móvil, que mantenga todo el proceso dentro de la web y que no ponga en riesgo la seguridad ni los datos personales, y explica tu elección.

## 16. Fase de prototipo: demo para mi socio

**Objetivo:** que mi socio pueda probar la web completa (registro, solicitud, chat, presupuesto, pago simulado y reseña) desde una URL, con datos de ejemplo y sin coste.

**Cuándo:** al terminar la fase 8, y solo cuando yo lo diga. Es el único momento antes del lanzamiento en que se crea el proyecto de Vercel.

**Planes (todo gratis en esta fase):**
- **Vercel Hobby:** se puede usar mientras sea un prototipo con datos de ejemplo y sin usuarios reales.
- **Supabase Free:** el proyecto de staging `zcvdjqvafrctgfapcjmb`. Tiene 500 MB de base de datos, 1 GB de archivos y 2 proyectos gratuitos por organización; se pausa tras una semana con poca actividad y no tiene copias automáticas.
- **Resend Free:** 100 emails al día, con el dominio verificado. Si aún no hay dominio, usa el remitente de pruebas de Resend y avísame de sus limitaciones (solo envía a la dirección de la cuenta).

**Emails de Supabase Auth en la demo (confirmación y recuperación).** No pasan por nuestro `EmailProvider`, así que no aparecen en la bandeja "Emails enviados" del modo demo. Sin dominio verificado, ni el remitente de pruebas de Resend ni el SMTP por defecto de Supabase (que solo envía a los miembros de la organización de Supabase, con unos pocos emails por hora) le harán llegar a mi socio el email de confirmación si se registra con su propio email. Opciones, por orden de preferencia:
1. **Comprar el dominio antes de la demo** (unos 10 €/año) y verificarlo en Resend: todo funciona como en producción.
2. Si aún no hay dominio: el registro con email y contraseña se prueba con las cuentas de demostración o con "Continuar con Google", y `docs/guia-demo.md` lo explica. Como alternativa, añadir a mi socio como miembro de la organización de Supabase para que el SMTP por defecto le envíe los emails.
Dime qué opción aplicas y no des por bueno el flujo de registro de la demo sin haberlo probado con un email que no sea el mío.

**Pasos.** Haz tú lo que se pueda hacer por terminal, y para lo que tenga que hacer yo en un panel dame instrucciones exactas, paso a paso:
1. Crear el proyecto de Vercel importando el repositorio de GitHub, con la región de funciones `fra1`.
2. Conectar Supabase:
   - con la integración del Vercel Marketplace o, si no permite enlazar un proyecto ya existente, poniendo las variables a mano;
   - asignar el proyecto de staging a los entornos Preview y Development;
   - Production queda vacío hasta el lanzamiento.
   - **Como Production no tiene variables, cada merge a `main` crearía un despliegue de producción que fallaría** (faltan las claves y la comprobación de `PAGOS_PROVEEDOR` lo para). Configura en Vercel el *Ignored Build Step* para que se omitan los builds con `VERCEL_ENV=production` hasta el lanzamiento, y documéntalo en la checklist de lanzamiento para quitarlo entonces.
3. Desplegar la rama `staging`, que tiene una URL estable (la URL de rama `…-git-staging-….vercel.app`).
4. Añadir esa URL en Supabase (Authentication → URL Configuration: Site URL y Redirect URLs) y en el cliente OAuth de Google.
5. Aplicar las migraciones y la semilla en staging.
6. Configurar las variables de Preview: `NEXT_PUBLIC_DEMO_MODE=true`, `PAGOS_PROVEEDOR=simulado`, `BETA_CERRADA=true`, `STAGING_USER`, `STAGING_PASSWORD` y las de la sección 14.7.

**Contraseña de staging:**
- Autenticación básica HTTP en `proxy.ts`, activa solo cuando existen `STAGING_USER` y `STAGING_PASSWORD`, que solo se configuran en Preview.
- Comparación en tiempo constante y cabecera `WWW-Authenticate`. La respuesta 401 también lleva las cabeceras de seguridad (la prueba de securityheaders.com de la fase 8 verá esa respuesta).
- Excluye `/api/cron/*`, `/api/webhooks/*` y `/api/salud`, que tienen su propia protección.
- Si la protección de despliegues de Vercel (Vercel Authentication) impide entrar a mi socio sin cuenta de Vercel, desactívala solo para las previews y explícame la consecuencia.
- `X-Robots-Tag: noindex` en todo staging (ya previsto en la sección 11.3).

**Cron de staging:** Vercel no ejecuta los cron jobs de `vercel.json` en las previews, así que en staging no habría confirmaciones automáticas, caducidades ni recordatorios. Lo sustituye `.github/workflows/cron-staging.yml`: una GitHub Action programada (por ejemplo, cada hora; es gratis en un repositorio público y consume pocos minutos en uno privado) que hace `POST` a `/api/cron/tareas` de la URL de staging con `Authorization: Bearer ${{ secrets.CRON_SECRET_STAGING }}`. La ruta ya está excluida de la autenticación básica. Ten en cuenta que GitHub puede retrasar los workflows programados y los desactiva tras 60 días sin actividad en el repositorio.

**Que no se pause:** esa Action hace consultas reales a la base de datos, lo que evita la pausa por inactividad de Supabase. Si aun así se pausa, se reactiva desde el panel; avísame de ello en el resumen.

**Qué NO se hace en esta fase:**
- meter datos reales de clientes o profesionales;
- anunciar la web;
- configurar el dominio de producción;
- cobrar comisión.

En cuanto entre el primer usuario real (también en la beta cerrada), se pasa a los planes de pago de la tabla siguiente.

**Costes:**

| | Prototipo / demo | Lanzamiento con usuarios reales |
|---|---|---|
| Vercel (web) | 0 € (Hobby) | 20 $/mes (Pro) |
| Supabase (base de datos) | 0 € (Free) | 25 $/mes más el uso (Pro: copias diarias y sin pausas) |
| Resend (emails) | 0 € (Free, 100 al día) | 20 $/mes (Pro, 50.000 al mes) |
| **Total** | **0 €** | **unos 65 $/mes** |

**Entregable:**
- La URL de staging, el usuario y la contraseña, solo en el chat y nunca en el repositorio.
- `docs/guia-demo.md` para mi socio: cómo entrar, cómo usar "Ver como cliente / Ver como profesional", dónde ver los emails (bandeja del modo demo), cómo registrarse según la opción de email elegida arriba y qué partes son simuladas.

---

## Anexo A. Modelo de datos (propuesta v1, pendiente de la revisión de la fase 0)

> **Sustituido.** La fase 0 revisó este anexo y la versión aprobada (v2) está en `docs/modelo-datos.md`, que es la referencia vinculante de las migraciones. Este anexo se conserva sin cambios como historial.

Este anexo es la referencia de las migraciones. En la fase 0 no lo rediseñes desde cero: revísalo, señala huecos y riesgos y propón cambios con su motivo.

**Convenciones comunes (no se repiten en cada tabla):**

- Nombres en español y `snake_case`, sin tildes ni eñes en identificadores (`resenas`, `anio`).
- Todas las tablas tienen `created_at timestamptz not null default now()` y `updated_at timestamptz not null default now()`, con el trigger `private.set_updated_at()`. Todo en UTC.
- Claves primarias `id uuid default gen_random_uuid()`, salvo las indicadas (claves naturales de catálogo o configuración y tablas internas de `private` que nunca salen por la API).
- **Todas las claves foráneas tienen índice** (aunque no se liste abajo).
- "Filtrado" en una columna significa que el trigger `private.filtrar_contacto()` la procesa antes de guardar (A.1, punto 8).
- Las longitudes máximas (`≤ n`) son `CHECK (char_length(col) <= n)` en la base de datos, además de Zod.
- "Protegida" significa que `authenticated` no tiene `UPDATE` sobre esa columna (`REVOKE UPDATE` sobre la tabla + `GRANT UPDATE (columnas permitidas)`), y un trigger lo comprueba otra vez.
- Esquemas: `public` (expuesto por la Data API), `private` (no expuesto; sin permisos sobre tablas para `anon` ni `authenticated`), y los de Supabase (`auth`, `storage`, `realtime`). Extensiones en `extensions`: `unaccent`, `pg_trgm` y, solo en local y CI, `pgtap`.

### A.1 Decisiones de diseño

1. **Escrituras de negocio solo mediante funciones.** Las tablas con estados, importes o textos que afectan a otra persona (`solicitudes`, `trabajos`, `tickets`, `presupuestos`, `presupuesto_partidas`, `confirmaciones`, `pagos`, `pago_movimientos`, `recibos`, `resenas`, `conversaciones`, `mensajes`, `incidencias`, `reportes`, `notificaciones`) **no conceden `INSERT`, `UPDATE` ni `DELETE` a `authenticated`**. Se modifican con funciones `public.*` `SECURITY DEFINER` (con `SET search_path = ''`, nombres cualificados y un comentario que explica por qué son `DEFINER`). Cada función, en una sola transacción: comprueba `auth.uid()`, rol, consentimientos vigentes, bloqueos y límite de peticiones; bloquea la fila con `SELECT … FOR UPDATE`; valida la transición; escribe; encola los emails; crea las notificaciones, y registra en `audit_log`. Las Server Actions validan con Zod y llaman a estas funciones **con la sesión del usuario** (nunca con la `service_role`). Los triggers `BEFORE UPDATE` de las máquinas de estado son una segunda barrera por si una función tiene un fallo. `EXECUTE` revocado a `public` y `anon` en todas, y concedido solo a quien corresponde (A.6).
2. **Perfil sin clave foránea hacia `auth.users`, a propósito.** `perfiles.id` es el mismo UUID que `auth.users.id`, pero sin FK: al eliminar una cuenta se borra el usuario de Auth (el email queda libre) y el perfil se conserva **anonimizado** para mantener trabajos, pagos, recibos y reseñas ("Usuario eliminado"). La coherencia la garantizan el trigger de alta `private.handle_new_user()` (en `auth.users`, `AFTER INSERT`) y el proceso de baja (A.10).
3. **El profesional tiene un id público propio.** `profesionales.id` es el que aparece en URLs y en todas las relaciones del catálogo; `profesionales.usuario_id` (el id de Auth) **nunca se concede a `anon`** por permisos de columna. Las políticas de las filas del profesional usan `(select private.mi_profesional_id())`, una función `STABLE SECURITY DEFINER` que se evalúa una vez por consulta.
4. **Nombres públicos desnormalizados.** `profesionales.nombre_publico` (nombre comercial, o nombre de pila + inicial del apellido) y `resenas.autor_nombre_publico` los rellena un trigger. Así, las vistas y consultas públicas no tocan `perfiles`, `perfiles_privados` ni `auth.users`. En la baja se sobrescriben con "Usuario eliminado".
5. **Rol y estado de la cuenta en el JWT.** El rol vive en `private.roles_usuario` (sin permisos de escritura para nadie salvo funciones y SQL). El Custom Access Token Hook `private.custom_access_token_hook(event jsonb)` añade los claims `user_role`, `onboarding_ok` (rol y nombre elegidos) y `avisos_ok` (consentimientos obligatorios vigentes aceptados), para que `proxy.ts` no consulte la base de datos en cada petición; tras aceptar los avisos se refresca la sesión. Las funciones vuelven a comprobarlo en la base de datos. Un rol por usuario en el MVP. El rol admin solo se asigna por SQL o por la semilla. `private.es_admin()` devuelve verdadero solo si `user_role = 'admin'` **y** `aal = 'aal2'`.
6. **Borrador de solicitud sin cuenta.** El formulario se guarda en el navegador hasta el último paso. Con email y contraseña, la Server Action valida y filtra el borrador y lo envía en `options.data.borrador_solicitud` de `signUp` (máximo 4 KB); `private.handle_new_user()` lo valida de nuevo, crea la fila de `solicitudes` con estado `pendiente_email` y borra esa clave de los metadatos. Cuando el usuario confirma el email y acepta los avisos, la Server Action de `/bienvenida/avisos` llama a `enviar_solicitud`. Con Google ya hay sesión y se llama directamente a `crear_solicitud` + `enviar_solicitud`. Las fotos se suben cuando ya hay sesión; si el usuario confirma en otro dispositivo, la solicitud sale sin fotos y puede añadirlas desde el chat. El rol que llega en los metadatos solo puede ser `cliente` o `profesional`; cualquier otro valor se ignora.
7. **Solicitud y trabajo separados.** `solicitudes` guarda lo que pide el cliente; `trabajos` nace al enviarla (relación 1:1) y lleva la máquina de estados, el ticket, la conversación, el presupuesto aceptado y el pago.
8. **Filtro de contacto también en Postgres.** `private.filtrar_contacto()` (trigger `BEFORE INSERT OR UPDATE`) aplica a las columnas marcadas como "filtrado" las mismas reglas que `lib/contact-filter.ts`: expresiones regulares POSIX sin cuantificadores anidados, aplicadas después del `CHECK` de longitud. Sustituye lo detectado por "•••• oculto", guarda el original en `private.moderacion_originales` y la detección en `private.filtro_detecciones`. Ambas implementaciones comparten `tests/fixtures/contact-filter.json`, que se ejecuta con Vitest y con pgTAP. Motivo: un `INSERT` directo por la API REST no pasa por la Server Action.
9. **Dinero.** Céntimos en `bigint`. Importes de cada partida en columnas generadas; redondeo por línea con `round(numeric)` (al alza desde la mitad, en valor absoluto); el total del presupuesto es la suma de las partidas. Comisión = `round(total × pct / 100)`; neto = total − comisión; `CHECK (comision_cent + neto_profesional_cent = importe_total_cent)`. El pago y el recibo guardan una foto fija de la comisión y del IVA.
10. **Numeración.** Ticket: secuencia `private.ticket_seq`, con el formato `TK-AAAA-NNNNNN` (el año es el de creación; el número no se reinicia, lo que el prompt permite). Recibo: `private.contadores_numeracion` (`UPDATE … SET ultimo = ultimo + 1 … RETURNING` dentro de la transacción de la captura). Si la transacción falla, el contador vuelve atrás y no quedan huecos.
11. **Tiempo real sin escuchar tablas.** Ninguna tabla se añade a la publicación `supabase_realtime`. Los triggers `AFTER INSERT` de `mensajes` y `notificaciones` llaman a `realtime.send(…, private => true)` en los canales `conversacion:{id}` y `usuario:{uid}`, con la fila ya filtrada. "Escribiendo…" es un broadcast del cliente que no se guarda. Políticas en `realtime.messages` en A.8.
12. **Límite de peticiones en Postgres (no Upstash).** Motivos: no añade proveedor ni cuenta; se comprueba **dentro de las mismas funciones** que escriben, así que no se puede esquivar llamando a la API directamente, y es transaccional. Coste: una escritura más por acción y una purga diaria. Ventana fija en `private.rate_limits`. Claves: `u:{uid}:{accion}` para usuarios con sesión; `ip:{hmac}:{accion}` para anónimos, donde el HMAC de la IP lo calcula el servidor con `RATE_LIMIT_SECRET` (nunca se guarda la IP en claro). Los límites por acción están en `configuracion` (A.9). Supabase Auth mantiene además sus propios límites.
13. **NIF e IBAN cifrados en la aplicación (no en Vault).** AES-256-GCM con `DATA_ENCRYPTION_KEY` (32 bytes, solo servidor). Formato `bytea` = versión de clave (1 byte) ‖ IV (12) ‖ texto cifrado ‖ etiqueta (16). La columna `clave_version` permite rotar la clave. Se elige frente a Supabase Vault porque así **la clave nunca está en la base de datos ni en sus copias** (`pg_dump`): con Vault, cualquiera con acceso SQL como `postgres` o con una copia y la clave raíz podría descifrar. Coste asumido: no se puede buscar por NIF (no hace falta). Se guardan en claro solo los últimos dígitos para mostrarlos enmascarados.
14. **Emails fiables sin datos de más.** Las funciones encolan con `private.encolar_email()`, que guarda el id del destinatario, **no su email**. El despachador (`lib/server/email/dispatcher.ts`, `server-only`) se ejecuta con `after()` y con el cron, toma filas con `FOR UPDATE SKIP LOCKED`, resuelve el email del destinatario en Auth en ese momento y guarda en `enviado_a` a qué dirección se envió. Por eso necesita la `service_role` (cuarto uso permitido, sección 12.2). No recibe ningún dato del usuario que hizo la acción.
15. **Datos que caducan.** Plazos en `configuracion` y aplicados por `private.purgar_caducados()`, que llama el cron (A.9).

### A.2 Diagrama entidad-relación

```mermaid
erDiagram
  PERFILES ||--|| PERFILES_PRIVADOS : "datos privados"
  PERFILES ||--|| ROLES_USUARIO : "rol (private)"
  PERFILES ||--o{ DIRECCIONES : "guarda"
  PERFILES ||--o{ METODOS_PAGO : "registra"
  PERFILES ||--o{ CONSENTIMIENTOS : "acepta"
  PERFILES ||--o{ NOTIFICACIONES : "recibe"
  PERFILES ||--o{ BLOQUEOS : "bloquea"
  PERFILES ||--o| PROFESIONALES : "puede ser"
  PERFILES ||--o| DATOS_FISCALES : "fiscal (private)"
  SECCIONES ||--o{ TIPOS_PROFESIONAL : "agrupa"
  TIPOS_PROFESIONAL ||--o{ PALABRAS_CLAVE : "se busca por"
  TIPOS_PROFESIONAL ||--o{ TIPO_PROFESIONAL_CERTIFICADOS : "exige"
  TIPOS_CERTIFICADO ||--o{ TIPO_PROFESIONAL_CERTIFICADOS : "exigido en"
  TIPOS_CERTIFICADO ||--o{ CERTIFICADOS : "es de tipo"
  BARRIOS ||--o{ PROFESIONALES : "base"
  BARRIOS ||--o{ ZONAS_COBERTURA : "cubierto"
  BARRIOS ||--o{ DIRECCIONES : "situa"
  PROFESIONALES ||--o{ PROFESIONAL_SERVICIOS : "ofrece"
  TIPOS_PROFESIONAL ||--o{ PROFESIONAL_SERVICIOS : "ofrecido"
  PROFESIONALES ||--o{ ZONAS_COBERTURA : "cubre"
  PROFESIONALES ||--o{ DISPONIBILIDAD : "franjas"
  PROFESIONALES ||--o{ CERTIFICADOS : "sube"
  PROFESIONALES ||--o{ GALERIA_FOTOS : "publica"
  PERFILES ||--o{ SOLICITUDES : "pide"
  PROFESIONALES ||--o{ SOLICITUDES : "recibe"
  TIPOS_PROFESIONAL ||--o{ SOLICITUDES : "de tipo"
  BARRIOS ||--o{ SOLICITUDES : "en"
  SOLICITUDES ||--o{ SOLICITUD_FOTOS : "adjunta"
  SOLICITUDES ||--o| TRABAJOS : "genera"
  TRABAJOS ||--|| TICKETS : "codigo"
  TRABAJOS ||--|| CONVERSACIONES : "chat"
  CONVERSACIONES ||--|{ CONVERSACION_PARTICIPANTES : "participan"
  PERFILES ||--o{ CONVERSACION_PARTICIPANTES : "participa"
  CONVERSACIONES ||--o{ MENSAJES : "contiene"
  TRABAJOS ||--o{ PRESUPUESTOS : "versiones"
  PRESUPUESTOS ||--|{ PRESUPUESTO_PARTIDAS : "partidas"
  TIPOS_IVA ||--o{ PRESUPUESTO_PARTIDAS : "aplica"
  TRABAJOS ||--o| TRABAJO_DIRECCIONES : "direccion compartida"
  TRABAJOS ||--o{ CONFIRMACIONES : "hecho"
  TRABAJOS ||--o{ TRABAJO_FOTOS : "resultado"
  TRABAJOS ||--o| PAGOS : "pago"
  METODOS_PAGO ||--o{ PAGOS : "usa"
  PAGOS ||--|{ PAGO_MOVIMIENTOS : "movimientos"
  PAGOS ||--o| RECIBOS : "recibo"
  TRABAJOS ||--o| RESENAS : "valoracion"
  TRABAJOS ||--o{ INCIDENCIAS : "incidencias"
  PERFILES ||--o{ REPORTES : "reporta"
  CONVERSACIONES ||--o{ REPORTES : "sobre"
  TRABAJOS ||--o{ EMAIL_OUTBOX : "hilo del ticket"
  EMAIL_OUTBOX ||--o{ EMAIL_EVENTOS : "eventos"
  EMAIL_OUTBOX ||--o| EMAILS_CAPTURADOS : "test y demo"
  FILTRO_DETECCIONES ||--o{ MODERACION_ORIGINALES : "originales"
  AUDIT_LOG {
    bigint id PK
  }
  RATE_LIMITS {
    text clave PK
  }
  CONTADORES_NUMERACION {
    text serie PK
  }
  CONFIGURACION {
    text clave PK
  }
```

`ROLES_USUARIO`, `DATOS_FISCALES`, `EMAIL_OUTBOX`, `EMAIL_EVENTOS`, `EMAILS_CAPTURADOS`, `FILTRO_DETECCIONES`, `MODERACION_ORIGINALES`, `AUDIT_LOG`, `RATE_LIMITS`, `CONTADORES_NUMERACION` y `CONFIGURACION` están en el esquema `private`; el resto, en `public`.

### A.3 Tipos enumerados (`public`)

| Enum | Valores |
|---|---|
| `rol_usuario` | `cliente`, `profesional`, `admin` |
| `estado_profesional` | `alta_incompleta`, `activo`, `suspendido`, `baja` |
| `estado_certificado` | `pendiente`, `verificado`, `rechazado`, `caducado` |
| `estado_moderacion` | `pendiente`, `aprobada`, `rechazada` |
| `tipo_foto_galeria` | `galeria`, `perfil` |
| `estado_solicitud` | `pendiente_email`, `enviada` |
| `urgencia_solicitud` | `hoy`, `esta_semana`, `sin_prisa` |
| `estado_trabajo` | `solicitado`, `presupuestado`, `aceptado`, `en_curso`, `en_incidencia`, `hecho`, `pagado`, `valorado`, `rechazado`, `cancelado` |
| `estado_presupuesto` | `enviado`, `aceptado`, `rechazado`, `sustituido`, `caducado`, `anulado` |
| `tipo_partida` | `mano_obra`, `materiales`, `desplazamiento`, `otro` |
| `parte_trabajo` | `cliente`, `profesional` |
| `origen_confirmacion` | `usuario`, `automatica`, `admin` |
| `estado_pago` | `autorizado`, `capturado`, `liquidado`, `anulado`, `reembolsado`, `fallido` |
| `tipo_movimiento_pago` | `autorizacion`, `captura`, `liquidacion`, `anulacion`, `reembolso` |
| `tipo_mensaje` | `texto`, `tarjeta_solicitud`, `tarjeta_presupuesto`, `tarjeta_estado`, `sistema` |
| `tipo_consentimiento` | `condiciones_uso`, `avisos_servicio`, `comunicaciones_comerciales`, `condiciones_profesional` |
| `estado_email_usuario` | `ok`, `rebotado`, `spam` |
| `estado_email` | `pendiente`, `enviando`, `enviado`, `fallido`, `descartado` |
| `categoria_email` | `autenticacion`, `servicio`, `comercial` |
| `tipo_evento_email` | `entregado`, `retrasado`, `rebotado`, `spam` |
| `motivo_incidencia` | `calidad`, `no_presentado`, `danos`, `importe`, `otro` |
| `estado_incidencia` | `abierta`, `en_revision`, `resuelta` |
| `resolucion_incidencia` | `a_favor_cliente`, `a_favor_profesional`, `acuerdo` |
| `motivo_reporte` | `contacto_externo`, `trato_inadecuado`, `fraude`, `contenido_inapropiado`, `otro` |
| `estado_reporte` | `abierto`, `resuelto`, `descartado` |
| `origen_texto` | `mensaje`, `solicitud`, `presupuesto`, `perfil`, `resena`, `incidencia`, `galeria`, `direccion`, `reporte` |
| `tipo_fiscal` | `autonomo`, `sociedad` |

### A.4 Diccionario de datos

Leyenda de permisos: **S** leer, **I** insertar, **U** actualizar, **D** borrar. "Participante" = cliente o profesional del trabajo. "Admin" = `private.es_admin()` (rol admin con `aal2`). "Servidor" = `service_role` en uno de sus cuatro usos. "RPC" = solo mediante las funciones de A.6.

#### Catálogo

**`public.secciones`**: las 12 secciones de servicios. S: todos (`anon` solo las activas) · I/U/D: admin.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| slug | text | no | `UNIQUE`, `CHECK (slug ~ '^[a-z0-9-]{2,60}$')` |
| nombre | text | no | ≤ 60 |
| descripcion | text | sí | ≤ 300 |
| icono | text | no | nombre del icono de `lucide-react` |
| orden | smallint | no | default 0 |
| activa | boolean | no | default true |

**`public.tipos_profesional`**: fontanero, frigorista, etc. S: todos · I/U/D: admin.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| seccion_id | uuid | no | FK `secciones` **RESTRICT** |
| slug | text | no | `UNIQUE` (se usa en `/ciudad-real/[tipo]`) |
| nombre / nombre_plural | text | no | ≤ 60 |
| requiere_habilitacion | boolean | no | default false |
| nota_habilitacion | text | sí | ≤ 120 ("Sí, para gas") |
| intro_seo | text | sí | ≤ 1500, texto de la página de aterrizaje |
| orden | smallint | no | default 0 |
| activo | boolean | no | default true |

**`public.palabras_clave`**: términos del autocompletado. S: todos · I/U/D: admin.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| tipo_profesional_id | uuid | no | FK **CASCADE** |
| termino | text | no | ≤ 60 |
| termino_norm | text | no | `GENERATED ALWAYS AS (public.normalizar(termino)) STORED`; `UNIQUE (tipo_profesional_id, termino_norm)`; índice GIN `gin_trgm_ops` |

`public.normalizar(text)`: `IMMUTABLE`, `PARALLEL SAFE`, `SET search_path = ''`; devuelve `lower(extensions.unaccent('extensions.unaccent'::regdictionary, $1))`. Envoltorio inmutable necesario para indexar.

**`public.tipos_certificado`**: carné de instalador de gas, RITE, gases fluorados, seguro de RC, etc. S: todos · I/U/D: admin.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| codigo | text | no | `UNIQUE`, `CHECK (codigo ~ '^[a-z0-9_]+$')` |
| nombre | text | no | ≤ 100 (es el texto de la insignia "Habilitación verificada · …") |
| descripcion | text | sí | ≤ 500 |
| caduca | boolean | no | si exige `caduca_en` |
| es_seguro | boolean | no | default false (seguro de responsabilidad civil) |

**`public.tipo_profesional_certificados`**: qué certificados exige cada tipo. S: todos · I/U/D: admin.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| tipo_profesional_id | uuid | no | PK compuesta; FK **CASCADE** |
| tipo_certificado_id | uuid | no | PK compuesta; FK **RESTRICT** |
| obligatorio | boolean | no | true: sin él, el profesional no aparece en ese tipo; false: solo da insignia |

**`public.barrios`**: barrios de Ciudad Real con coordenadas aproximadas. S: todos · I/U/D: admin.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| slug | text | no | `UNIQUE` |
| nombre | text | no | ≤ 80 |
| municipio | text | no | default 'Ciudad Real' |
| lat | numeric(9,6) | no | `CHECK (lat BETWEEN -90 AND 90)` |
| lng | numeric(9,6) | no | `CHECK (lng BETWEEN -180 AND 180)` |
| activo | boolean | no | default true |

**`public.tipos_iva`**: S: `authenticated` · I/U/D: admin.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| codigo | text | no | PK (`general_21`, `reducido_10_vivienda`) |
| nombre | text | no | ≤ 80 |
| porcentaje | numeric(5,2) | no | `CHECK (porcentaje BETWEEN 0 AND 100)` |
| descripcion_uso | text | sí | ≤ 500 (cuándo se puede aplicar; lo valida el gestor) |
| activo | boolean | no | default true |

#### Usuarios y cuenta

**`public.perfiles`**: un registro por usuario. S: propio; contraparte de una conversación común (solo `nombre_mostrar`, `avatar_path`); admin · U: propio, solo `avatar_path` · I/D: nadie (trigger de alta y proceso de baja).

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK = `auth.users.id`, **sin FK** (A.1, punto 2) |
| nombre_mostrar | text | no | ≤ 60, nombre de pila + inicial; lo calcula un trigger desde `perfiles_privados`. Protegida |
| avatar_path | text | sí | ruta en el bucket `avatares` |
| onboarding_completado | boolean | no | default false. Protegida (RPC `completar_onboarding`) |
| email_estado | estado_email_usuario | no | default `ok`; lo cambia el webhook de Resend. Protegida |
| baja_at | timestamptz | sí | fecha de la baja. Protegida |

**`public.perfiles_privados`**: S/U: propio (columnas `nombre`, `apellidos`, `telefono`); S: admin · I: trigger de alta · D: proceso de baja.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| usuario_id | uuid | no | PK; FK `perfiles` **CASCADE** |
| nombre | text | no | ≤ 50 |
| apellidos | text | sí | ≤ 100 |
| telefono | text | sí | `CHECK (telefono ~ '^\+[1-9][0-9]{7,14}$')` (E.164); nunca visible para el profesional |

**`private.roles_usuario`**: solo funciones, el hook y SQL.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| usuario_id | uuid | no | PK; FK `perfiles` **CASCADE** |
| rol | rol_usuario | no | |
| asignado_por | uuid | sí | null = alta propia; id del admin o "semilla" en el comentario de la migración |

Permisos: `GRANT SELECT` a `supabase_auth_admin` (lo necesita el hook); nada a `anon` ni `authenticated`.

**`public.direcciones`**: direcciones guardadas del cliente. S/I/U/D: propio · S: admin.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| usuario_id | uuid | no | FK `perfiles` **CASCADE**; `WITH CHECK (usuario_id = auth.uid())` |
| alias | text | sí | ≤ 40 ("Casa") |
| linea1 | text | no | ≤ 120 |
| linea2 | text | sí | ≤ 120 |
| codigo_postal | text | no | `CHECK (codigo_postal ~ '^[0-9]{5}$')` |
| municipio | text | no | default 'Ciudad Real', ≤ 80 |
| barrio_id | uuid | no | FK `barrios` **RESTRICT** |
| notas_acceso | text | sí | ≤ 200, filtrado |
| es_principal | boolean | no | default false; índice único parcial `(usuario_id) WHERE es_principal` |

**`public.metodos_pago`**: tarjetas simuladas (con Stripe: el `PaymentMethod`). S/I/D: propio. Nunca se guarda un número de tarjeta.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| usuario_id | uuid | no | FK `perfiles` **CASCADE** |
| proveedor | text | no | `CHECK (proveedor IN ('simulado','stripe'))` |
| proveedor_ref | text | no | token del proveedor |
| marca | text | sí | ≤ 20 |
| ultimos4 | char(4) | no | `CHECK (ultimos4 ~ '^[0-9]{4}$')` |
| caduca_mes / caduca_anio | smallint | no | `CHECK (caduca_mes BETWEEN 1 AND 12)` |
| predeterminado | boolean | no | índice único parcial `(usuario_id) WHERE predeterminado` |

**`public.consentimientos`**: condiciones, avisos obligatorios y publicidad. S: propio, admin · I: propio (`WITH CHECK usuario_id = auth.uid() AND version = private.version_vigente(tipo)`) · U: propio, solo `retirado_at` y solo para `comunicaciones_comerciales` (trigger) · D: nadie.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| usuario_id | uuid | no | FK `perfiles` **RESTRICT** (prueba del consentimiento; sobrevive anonimizada) |
| tipo | tipo_consentimiento | no | |
| version | text | no | ≤ 20, versión del texto aceptado |
| aceptado_at | timestamptz | no | default `now()` |
| retirado_at | timestamptz | sí | `CHECK (retirado_at IS NULL OR retirado_at >= aceptado_at)`; solo se fija una vez |
| origen | text | no | `CHECK (origen IN ('registro','google_onboarding','bienvenida_avisos','perfil','alta_profesional'))` |

Índice único parcial `(usuario_id, tipo, version) WHERE retirado_at IS NULL`. Los `avisos_servicio` no se pueden retirar (forman parte del contrato; se dejan de enviar al dar de baja la cuenta).

**`private.datos_fiscales`**: datos fiscales del profesional. Acceso solo con las RPC `guardar_datos_fiscales` (recibe los valores ya cifrados por el servidor) y `mis_datos_fiscales` (devuelve solo los valores enmascarados); admin, por el servidor.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| usuario_id | uuid | no | PK; FK `perfiles` **RESTRICT** (se conserva el plazo legal) |
| tipo | tipo_fiscal | no | |
| razon_social | text | no | ≤ 150 |
| nif_cifrado | bytea | no | AES-256-GCM (A.1, punto 13) |
| nif_final | char(3) | no | para mostrar `•••••123X` |
| iban_cifrado | bytea | sí | |
| iban_final | char(4) | sí | para mostrar `ES12 •••• •••• 1234` |
| clave_version | smallint | no | `CHECK (clave_version > 0)` |
| alta_confirmada | boolean | no | declara estar dado de alta como autónomo o sociedad |
| conservar_hasta | date | sí | se fija en la baja; la purga borra la fila al llegar la fecha |

#### Profesionales

**`public.profesionales`**: perfil profesional y su ficha pública. S: `anon` y `authenticated` si `estado = 'activo'` (sin `usuario_id`, `resp_suma_min` ni `resp_n` por permisos de columna); propio en cualquier estado; admin · I: RPC `alta_profesional` · U: propio, solo `nombre_comercial`, `descripcion`, `barrio_base_id`, `radio_km` · D: nadie.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK pública |
| usuario_id | uuid | no | `UNIQUE`; FK `perfiles` **RESTRICT**; nunca se concede a `anon` |
| slug | text | no | `UNIQUE`; lo genera la función de alta (`juan-m-fontanero-ciudad-real`, con sufijo si se repite). Protegida |
| nombre_publico | text | no | ≤ 80; trigger. Protegida |
| nombre_comercial | text | sí | ≤ 80, filtrado |
| descripcion | text | sí | ≤ 1500, filtrado |
| foto_path | text | sí | ruta en el bucket `publico`; solo se rellena al aprobar la foto. Protegida |
| barrio_base_id | uuid | no | FK `barrios` **RESTRICT** (zona base, nunca su domicilio) |
| radio_km | smallint | no | default 10, `CHECK (radio_km BETWEEN 1 AND 60)` |
| estado | estado_profesional | no | default `alta_incompleta`. Protegida |
| puntuacion_media | numeric(3,2) | sí | `CHECK (puntuacion_media BETWEEN 1 AND 5)`; trigger. Protegida |
| num_resenas | integer | no | default 0, `CHECK (>= 0)`; trigger. Protegida |
| num_trabajos | integer | no | default 0, `CHECK (>= 0)`; trigger (trabajos pagados). Protegida |
| resp_suma_min | bigint | no | default 0; trigger. Protegida |
| resp_n | integer | no | default 0; trigger. Protegida |
| tiempo_respuesta_min | integer | sí | `GENERATED ALWAYS AS (CASE WHEN resp_n > 0 THEN (resp_suma_min / resp_n)::int END) STORED` |
| activo_desde | timestamptz | sí | |

**`public.profesional_servicios`**: tipos que ofrece y precio "desde". S: todos si `activo AND habilitado` y el profesional está activo; propio siempre · I/D: propio · U: propio, solo `precio_desde_cent`, `unidad_precio`, `activo`.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| profesional_id | uuid | no | FK `profesionales` **CASCADE** |
| tipo_profesional_id | uuid | no | FK **RESTRICT**; `UNIQUE (profesional_id, tipo_profesional_id)` |
| precio_desde_cent | bigint | sí | `CHECK (>= 0)` |
| unidad_precio | text | sí | `CHECK (unidad_precio IN ('hora','visita','servicio','m2'))` |
| habilitado | boolean | no | default false; trigger: true si el tipo no exige habilitación o si tiene verificados y en vigor todos los certificados obligatorios. Protegida |
| activo | boolean | no | default true |

**`public.zonas_cobertura`**: barrios que cubre además del radio. S: todos · I/D: propio.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| profesional_id | uuid | no | FK **CASCADE** |
| barrio_id | uuid | no | FK **RESTRICT**; `UNIQUE (profesional_id, barrio_id)` |

**`public.disponibilidad`**: franjas semanales. S: todos · I/U/D: propio.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| profesional_id | uuid | no | FK **CASCADE** |
| dia_semana | smallint | no | `CHECK (dia_semana BETWEEN 1 AND 7)` (ISO, 1 = lunes) |
| hora_inicio / hora_fin | time | no | `CHECK (hora_fin > hora_inicio)`; hora de `Europe/Madrid` |

**`public.certificados`**: habilitaciones y seguro. S: propio, admin; `anon`/`authenticated` solo `id`, `profesional_id`, `tipo_certificado_id`, `estado` si `estado = 'verificado'` (para la insignia) · I: propio, con `estado = 'pendiente'` · D: propio si `pendiente` · U: RPC de admin.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| profesional_id | uuid | no | FK **CASCADE** |
| tipo_certificado_id | uuid | no | FK **RESTRICT** |
| archivo_path | text | no | bucket privado `documentos-pro` |
| numero_registro | text | sí | ≤ 60 |
| emitido_en | date | sí | |
| caduca_en | date | sí | `CHECK (caduca_en IS NULL OR emitido_en IS NULL OR caduca_en > emitido_en)` |
| estado | estado_certificado | no | default `pendiente`. Protegida |
| motivo_rechazo | text | sí | ≤ 300 |
| revisado_por | uuid | sí | FK `perfiles` **SET NULL** |
| revisado_at | timestamptz | sí | |
| aviso_caducidad_at | timestamptz | sí | email de 30 días enviado |

**`public.galeria_fotos`**: galería y foto de perfil, con moderación. S: todos si `estado = 'aprobada'` (sin `path_pendiente`); propio siempre; admin · I: propio, con `estado = 'pendiente'` · U: propio, solo `orden` y `texto_alt` · D: propio.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| profesional_id | uuid | no | FK **CASCADE** |
| tipo | tipo_foto_galeria | no | default `galeria`; al aprobar una `perfil` se copia a `profesionales.foto_path` |
| path_pendiente | text | no | bucket privado `pendiente-moderacion` |
| path_publico | text | sí | bucket `publico`; lo rellena el servidor al aprobar. Protegida |
| ancho / alto | integer | no | `CHECK (> 0)` |
| texto_alt | text | sí | ≤ 150, filtrado |
| orden | smallint | no | default 0 |
| estado | estado_moderacion | no | default `pendiente`. Protegida |
| motivo_rechazo | text | sí | ≤ 300 |
| revisado_por | uuid | sí | FK `perfiles` **SET NULL** |
| revisado_at | timestamptz | sí | |

#### Solicitudes y trabajos

**`public.solicitudes`**: S: cliente propio; profesional destinatario solo si `estado = 'enviada'`; admin · I/U: RPC y trigger de alta · D: purga del cron (borradores caducados).

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| cliente_id | uuid | no | FK `perfiles` **RESTRICT** |
| profesional_id | uuid | no | FK `profesionales` **RESTRICT** |
| tipo_profesional_id | uuid | no | FK **RESTRICT**; el profesional debe ofrecerlo y estar habilitado (se comprueba en la RPC) |
| titulo | text | no | ≤ 80, filtrado |
| descripcion | text | no | ≤ 2000, filtrado |
| detalles | jsonb | no | default `'{}'`; `CHECK (jsonb_typeof(detalles) = 'object' AND pg_column_size(detalles) <= 4096)`; los valores de texto también se filtran |
| urgencia | urgencia_solicitud | no | |
| fecha_preferida | date | sí | `CHECK (fecha_preferida >= (created_at AT TIME ZONE 'Europe/Madrid')::date)` |
| barrio_id | uuid | no | FK `barrios` **RESTRICT** |
| estado | estado_solicitud | no | default `pendiente_email` |
| enviada_at | timestamptz | sí | `CHECK ((estado = 'enviada') = (enviada_at IS NOT NULL))` |
| expira_at | timestamptz | sí | `created_at + retencion_borradores_dias`; null al enviarse |

**`public.solicitud_fotos`**: máximo 6 por solicitud (trigger). S: como la solicitud · I: cliente propio mientras el trabajo esté en `solicitado` o `presupuestado` · D: cliente propio mientras esté en `solicitado`.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| solicitud_id | uuid | no | FK **CASCADE** |
| path | text | no | bucket privado `solicitudes`, `{cliente_id}/{solicitud_id}/{uuid}.webp` |
| ancho / alto | integer | no | `CHECK (> 0)` |
| orden | smallint | no | default 0 |

**`public.trabajos`**: la máquina de estados del trabajo. S: participantes, admin · I/U: RPC (más el trigger de transiciones) · D: nadie.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| solicitud_id | uuid | no | `UNIQUE`; FK **RESTRICT** |
| cliente_id | uuid | no | FK `perfiles` **RESTRICT**; copiado de la solicitud, inmutable |
| profesional_id | uuid | no | FK `profesionales` **RESTRICT**; inmutable |
| estado | estado_trabajo | no | default `solicitado`; trigger de transiciones (A.5) |
| presupuesto_aceptado_id | uuid | sí | FK `presupuestos` **RESTRICT** (se crea después de ambas tablas) |
| fecha_programada | timestamptz | sí | del presupuesto aceptado |
| primera_respuesta_at | timestamptz | sí | primer mensaje, presupuesto o rechazo del profesional; alimenta el tiempo medio de respuesta |
| iniciado_at / hecho_at / pagado_at / valorado_at / cerrado_at | timestamptz | sí | `CHECK` de orden: `hecho_at >= iniciado_at`, `pagado_at >= hecho_at`, `valorado_at >= pagado_at` |
| plazo_confirmacion_at | timestamptz | sí | primera confirmación + `plazo_autoconfirmacion_h` |
| aviso_autoconfirmacion_at | timestamptz | sí | aviso previo enviado |
| recordatorio_enviado_at | timestamptz | sí | recordatorio del día anterior enviado |
| cerrado_por | uuid | sí | FK `perfiles` **SET NULL** (quién rechazó o canceló) |
| motivo_cierre | text | sí | ≤ 300, filtrado |

**`public.tickets`**: S: participantes, admin · I: RPC.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| trabajo_id | uuid | no | `UNIQUE`; FK **RESTRICT** |
| codigo | text | no | `UNIQUE`, `CHECK (codigo ~ '^TK-[0-9]{4}-[0-9]{6}$')` |
| message_id_raiz | text | no | `UNIQUE`; `<tk-2026-000123@[DOMINIO]>`, raíz del hilo (`In-Reply-To` / `References`) |

Nota: el código es correlativo y por tanto adivinable. `/trabajo/[ticket]` responde **404** tanto si no existe como si no es tuyo, para no confirmar su existencia.

**`public.trabajo_direcciones`**: foto fija de la dirección exacta, creada al aceptar el presupuesto. S: cliente del trabajo siempre; profesional solo si `estado IN ('aceptado','en_curso','en_incidencia','hecho')` (minimización: al cobrarse deja de verla) · I: RPC `aceptar_presupuesto` · D: purga a los 12 meses del cierre.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| trabajo_id | uuid | no | PK; FK **RESTRICT** |
| linea1 / linea2 / codigo_postal / municipio / notas_acceso | text | — | mismas reglas que `direcciones` |
| barrio_id | uuid | no | FK **RESTRICT** |
| compartida_at | timestamptz | no | default `now()` |

**`public.confirmaciones`**: S: participantes, admin · I: RPC `marcar_hecho`, cron, admin.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| trabajo_id | uuid | no | FK **RESTRICT**; `UNIQUE (trabajo_id, parte)` |
| parte | parte_trabajo | no | |
| origen | origen_confirmacion | no | |
| usuario_id | uuid | sí | FK `perfiles` **SET NULL**; null si es automática |

**`public.trabajo_fotos`**: fotos del resultado, sin EXIF, máximo 10. S: participantes · I: profesional del trabajo en `en_curso` o `hecho`.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| trabajo_id | uuid | no | FK **RESTRICT** |
| subida_por | uuid | no | FK `perfiles` **RESTRICT** |
| path | text | no | bucket privado `trabajos` |
| ancho / alto | integer | no | `CHECK (> 0)` |

#### Presupuestos

**`public.presupuestos`**: versionados e inmutables. S: participantes, admin · I/U: RPC. Un trigger impide cambiar cualquier columna salvo `estado`, `respondido_at` y `motivo_rechazo`, y solo en las transiciones permitidas.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| trabajo_id | uuid | no | FK **RESTRICT** |
| version | smallint | no | `CHECK (version >= 1)`; `UNIQUE (trabajo_id, version)` |
| estado | estado_presupuesto | no | default `enviado` |
| concepto | text | no | ≤ 120, filtrado |
| fecha_propuesta | timestamptz | no | |
| duracion_estimada_min | integer | no | `CHECK (duracion_estimada_min BETWEEN 15 AND 129600)` |
| valido_hasta | date | no | `CHECK (valido_hasta >= (created_at AT TIME ZONE 'Europe/Madrid')::date)` |
| notas | text | sí | ≤ 1000, filtrado |
| base_cent / iva_cent / total_cent | bigint | no | `CHECK (>= 0)`, `CHECK (total_cent = base_cent + iva_cent)` |
| respondido_at | timestamptz | sí | |
| motivo_rechazo | text | sí | ≤ 300, filtrado |

Índices únicos parciales: `(trabajo_id) WHERE estado = 'aceptado'` (como máximo uno aceptado) y `(trabajo_id) WHERE estado = 'enviado'` (como máximo uno vigente). Un trigger de restricción `DEFERRABLE INITIALLY DEFERRED` comprueba al hacer commit que hay al menos una partida y que los totales coinciden con la suma de las partidas. Así, el total que envíe el cliente se ignora.

**`public.presupuesto_partidas`**: máximo 30 por presupuesto. S: como el presupuesto · I: solo dentro de la transacción que crea el presupuesto (trigger: `presupuestos.created_at = now()`) · U/D: nunca.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| presupuesto_id | uuid | no | FK **RESTRICT** |
| orden | smallint | no | |
| tipo | tipo_partida | no | |
| descripcion | text | no | ≤ 200, filtrado |
| cantidad | numeric(10,2) | no | `CHECK (cantidad > 0)` |
| precio_unitario_cent | bigint | no | `CHECK (precio_unitario_cent BETWEEN 0 AND 100000000)` (sin IVA) |
| tipo_iva_codigo | text | no | FK `tipos_iva` **RESTRICT** |
| iva_pct | numeric(5,2) | no | foto fija que copia un trigger desde `tipos_iva` (ignora el valor recibido) |
| base_cent | bigint | no | `GENERATED ALWAYS AS (round(cantidad * precio_unitario_cent)::bigint) STORED` |
| iva_cent | bigint | no | `GENERATED ALWAYS AS (round(round(cantidad * precio_unitario_cent) * iva_pct / 100)::bigint) STORED` |

#### Pagos y recibos

**`public.pagos`**: un pago por trabajo. S: participantes, admin · I/U: RPC y cron (a través de `PaymentProvider`) · D: nunca.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| trabajo_id | uuid | no | `UNIQUE`; FK **RESTRICT** |
| presupuesto_id | uuid | no | FK **RESTRICT** |
| metodo_pago_id | uuid | sí | FK `metodos_pago` **SET NULL** |
| estado | estado_pago | no | trigger de transiciones |
| importe_total_cent | bigint | no | `CHECK (> 0)` |
| base_cent / iva_cent | bigint | no | foto fija |
| iva_desglose | jsonb | no | foto fija: `[{codigo, pct, base_cent, iva_cent}]` |
| comision_pct | numeric(5,2) | no | foto fija, `CHECK (BETWEEN 0 AND 100)` |
| comision_cent / neto_profesional_cent | bigint | no | `CHECK (>= 0)`, `CHECK (comision_cent + neto_profesional_cent = importe_total_cent)` |
| proveedor | text | no | default 'simulado' |
| proveedor_ref | text | sí | |
| autorizado_at / capturado_at / liquidado_at / anulado_at / reembolsado_at | timestamptz | sí | |

**`public.pago_movimientos`**: libro de movimientos, solo inserción. S: admin · I: RPC y cron · U/D: nunca (trigger).

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| pago_id | uuid | no | FK **RESTRICT** |
| tipo | tipo_movimiento_pago | no | |
| importe_cent | bigint | no | `CHECK (>= 0)` |
| idempotency_key | text | no | `UNIQUE` (`captura:{trabajo_id}`, `liquidacion:{pago_id}`…): repetir la operación no duplica el cobro |
| resultado | text | no | `CHECK (resultado IN ('ok','error'))` |
| error | text | sí | ≤ 300 |
| proveedor_ref | text | sí | |

**`public.recibos`**: inmutables. S: participantes, admin · I: RPC de captura · U/D: nunca.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| numero | text | no | `UNIQUE`, `CHECK (numero ~ '^RC-[0-9]{4}-[0-9]{6}$')` |
| serie | text | no | default 'RC' |
| anio | smallint | no | |
| correlativo | integer | no | `CHECK (> 0)`; `UNIQUE (serie, anio, correlativo)` |
| pago_id | uuid | no | `UNIQUE`; FK **RESTRICT** |
| trabajo_id | uuid | no | FK **RESTRICT** |
| emitido_at | timestamptz | no | |
| total_cent | bigint | no | |
| datos | jsonb | no | foto fija: ticket, nombres públicos, partidas, IVA, total |

**`private.contadores_numeracion`**: PK `(serie, anio)`; `ultimo integer not null default 0 CHECK (ultimo >= 0)`. Solo `private.siguiente_numero(serie, anio)`.

#### Valoraciones

**`public.resenas`**: S: todos si `visible` (sin `cliente_id` para `anon`); participantes; admin · I: RPC `crear_resena` · U: admin (`visible`, `oculta_motivo`) · D: nunca. Un trigger `BEFORE INSERT` rechaza la reseña si el trabajo no está `pagado`, si quien la crea no es su cliente o si el pago no está capturado: la regla vive en la base de datos, no en la interfaz.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| trabajo_id | uuid | no | `UNIQUE`; FK **RESTRICT** |
| profesional_id | uuid | no | FK **RESTRICT** |
| cliente_id | uuid | no | FK `perfiles` **RESTRICT** |
| autor_nombre_publico | text | no | ≤ 60; "Laura M." o "Usuario eliminado" |
| puntuacion | smallint | no | `CHECK (puntuacion BETWEEN 1 AND 5)` |
| comentario | text | sí | ≤ 1000, filtrado |
| visible | boolean | no | default true |
| oculta_motivo | text | sí | ≤ 300 |

#### Chat y notificaciones

**`public.conversaciones`**: una por trabajo. S: participantes, admin · I: RPC.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| trabajo_id | uuid | no | `UNIQUE`; FK **RESTRICT** |
| ultimo_mensaje_at | timestamptz | sí | |

**`public.conversacion_participantes`**: S: participantes de la misma conversación · U: propio, solo `last_read_at` (un trigger solo lo deja avanzar y no más allá de `now()`, y pone `aviso_email_pendiente = false`) · I: RPC.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| conversacion_id | uuid | no | PK compuesta; FK **CASCADE** |
| usuario_id | uuid | no | PK compuesta; FK `perfiles` **RESTRICT** |
| papel | parte_trabajo | no | |
| last_read_at | timestamptz | sí | |
| aviso_email_pendiente | boolean | no | default false; regla "un email por conversación hasta que la abra". Protegida |

**`public.mensajes`**: S: participantes, admin · I: RPC `enviar_mensaje` (límite de peticiones, bloqueos; no se puede escribir en trabajos `rechazado` o `cancelado`, ni más de 30 días después de `pagado`) · U/D: nunca.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| conversacion_id | uuid | no | FK **RESTRICT** |
| autor_id | uuid | sí | FK `perfiles` **RESTRICT**; null en mensajes del sistema |
| tipo | tipo_mensaje | no | |
| cuerpo | text | sí | ≤ 2000, filtrado; `CHECK (tipo <> 'texto' OR char_length(btrim(cuerpo)) > 0)` |
| presupuesto_id | uuid | sí | FK **RESTRICT**; obligatorio si `tipo = 'tarjeta_presupuesto'` |
| datos | jsonb | sí | contenido de las tarjetas |
| contenia_contacto | boolean | no | default false; lo pone el trigger del filtro |

**`public.notificaciones`**: campana. S: propio · U: propio, solo `leida_at` · I: funciones.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| usuario_id | uuid | no | FK `perfiles` **CASCADE** |
| tipo | text | no | `CHECK` con la lista de eventos de la sección 7.2 |
| titulo | text | no | ≤ 120 |
| cuerpo | text | sí | ≤ 300 |
| url | text | no | `CHECK (url ~ '^/[^/\\]')` (solo rutas internas) |
| trabajo_id | uuid | sí | FK **SET NULL** |
| leida_at | timestamptz | sí | |

#### Incidencias, reportes y bloqueos

**`public.incidencias`**: solo antes del cobro (en `aceptado` o `en_curso`). Las reclamaciones posteriores al pago siguen el procedimiento de `/condiciones`. S: participantes, admin · I: RPC `abrir_incidencia` · U: RPC de admin.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| trabajo_id | uuid | no | FK **RESTRICT**; índice único parcial `(trabajo_id) WHERE estado <> 'resuelta'` |
| abierta_por | uuid | no | FK `perfiles` **RESTRICT** |
| motivo | motivo_incidencia | no | |
| descripcion | text | no | ≤ 2000, filtrado |
| estado | estado_incidencia | no | default `abierta` |
| resolucion | resolucion_incidencia | sí | `CHECK ((estado = 'resuelta') = (resolucion IS NOT NULL))` |
| nota_resolucion | text | sí | ≤ 1000 |
| resuelta_por | uuid | sí | FK `perfiles` **SET NULL** |
| resuelta_at | timestamptz | sí | |

**`public.reportes`**: S: admin · I: RPC `reportar` (participante de la conversación; límite de peticiones) · U: admin.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| reportado_por | uuid | no | FK `perfiles` **RESTRICT** |
| usuario_reportado_id | uuid | no | FK `perfiles` **RESTRICT**; `CHECK (usuario_reportado_id <> reportado_por)` |
| conversacion_id | uuid | sí | FK **SET NULL** |
| mensaje_id | uuid | sí | FK **SET NULL** |
| motivo | motivo_reporte | no | |
| descripcion | text | sí | ≤ 1000, filtrado |
| estado | estado_reporte | no | default `abierto` |
| revisado_por | uuid | sí | FK `perfiles` **SET NULL** |
| revisado_at | timestamptz | sí | |
| nota_admin | text | sí | ≤ 1000 |

**`public.bloqueos`**: S/I/D: propio (como `bloqueador_id`). Un usuario bloqueado no puede enviar mensajes ni solicitudes a quien le bloqueó (se comprueba en las RPC).

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| bloqueador_id | uuid | no | PK compuesta; FK `perfiles` **CASCADE** |
| bloqueado_id | uuid | no | PK compuesta; FK `perfiles` **CASCADE**; `CHECK (bloqueado_id <> bloqueador_id)` |

#### Operación (esquema `private`)

**`private.email_outbox`**

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| idempotency_key | text | no | `UNIQUE` (`presupuesto_recibido:{presupuesto_id}`, `chat:{conversacion_id}:{usuario_id}:{last_read_at}`…) |
| destinatario_id | uuid | sí | FK `perfiles` **SET NULL** |
| plantilla | text | no | `CHECK` con la lista de plantillas de la sección 7.2 |
| categoria | categoria_email | no | los `comercial` solo se encolan con el consentimiento vigente |
| datos | jsonb | no | datos de la plantilla, ya filtrados; nunca NIF, IBAN ni contacto de la otra parte |
| trabajo_id | uuid | sí | FK `trabajos` **SET NULL** |
| asunto | text | no | ≤ 200, con `[TK-…]` si hay ticket |
| message_id / in_reply_to | text | sí | cabeceras del hilo |
| estado | estado_email | no | default `pendiente` |
| intentos | smallint | no | default 0, `CHECK (intentos BETWEEN 0 AND 3)` |
| ultimo_error | text | sí | ≤ 500, sin datos personales |
| proximo_intento_at | timestamptz | no | default `now()` |
| enviado_at | timestamptz | sí | |
| enviado_a | text | sí | email al que se envió (se purga con la fila) |
| proveedor_id | text | sí | id de Resend; `UNIQUE` |

**`private.email_eventos`**: webhook de Resend.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| outbox_id | uuid | sí | FK **SET NULL** |
| proveedor_id | text | no | |
| tipo | tipo_evento_email | no | `rebotado` y `spam` actualizan `perfiles.email_estado` |
| webhook_id | text | no | `UNIQUE` (id de Svix: el mismo evento no se procesa dos veces) |
| ocurrido_at | timestamptz | no | |

**`private.emails_capturados`**: solo para el `EmailProvider` de test y el modo demo (staging). La bandeja "Emails enviados" del modo demo lo lee con la RPC `demo_mis_emails()`, que devuelve solo los emails del usuario y falla si `configuracion.modo_demo` no es `true`.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| outbox_id | uuid | sí | FK **CASCADE** |
| destinatario_id | uuid | sí | FK `perfiles` **CASCADE** |
| asunto / html / texto | text | no | |

**`private.filtro_detecciones`**

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| usuario_id | uuid | sí | FK `perfiles` **SET NULL**; índice `(usuario_id, created_at)` para detectar reincidentes |
| origen | origen_texto | no | |
| registro_id | uuid | no | fila afectada |
| conversacion_id | uuid | sí | FK **SET NULL** |
| tipos | text[] | no | `CHECK (tipos <@ ARRAY['telefono','email','url','red_social'])` |

**`private.moderacion_originales`**

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| deteccion_id | uuid | no | FK **CASCADE** |
| campo | text | no | `tabla.columna` |
| texto_original | text | no | ≤ 4000 |
| expira_at | timestamptz | no | `created_at + retencion_moderacion_meses`; índice para la purga |

**`private.audit_log`**: solo inserción. `REVOKE UPDATE, DELETE, TRUNCATE` a todos los roles de aplicación, y un trigger que lanza una excepción ante `UPDATE` o `DELETE`.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | bigint | no | PK `GENERATED ALWAYS AS IDENTITY` (interna, nunca sale por la API) |
| actor_id | uuid | sí | null = sistema o cron |
| actor_rol | text | no | `CHECK (actor_rol IN ('cliente','profesional','admin','sistema'))` |
| accion | text | no | `trabajo.transicion`, `transicion_rechazada`, `certificado.verificar`, `admin.*`… |
| tabla | text | no | |
| registro_id | uuid | sí | índice `(tabla, registro_id)` |
| antes / despues | jsonb | sí | solo los campos relevantes; nunca NIF, IBAN ni textos de mensajes |

Las transiciones rechazadas también se registran. Como la excepción deshace la transacción, se escriben con una función autónoma: la RPC captura el error, lo registra en una transacción nueva con `private.registrar_rechazo()` y vuelve a lanzarlo.

**`private.rate_limits`**: PK `(clave, ventana_inicio)`; `contador integer not null CHECK (contador > 0)`; índice en `ventana_inicio` para la purga. Solo `private.consumir_limite(clave, accion)`, que hace `INSERT … ON CONFLICT DO UPDATE SET contador = contador + 1 RETURNING contador` y lanza `RATE_LIMIT` (la Server Action lo convierte en 429).

**`private.configuracion`**: `clave text PK`, `valor jsonb not null`, `descripcion text`, `actualizado_por uuid`. Claves en A.9. La parte pública (versiones de los textos legales, comisión, plazos) se lee con `public.config_publica()`, que devuelve solo una lista cerrada de claves.

#### Vistas y funciones de lectura públicas

- **`public.v_profesionales_publicos`** (`security_invoker = true`): `id`, `slug`, `nombre_publico`, `foto_path`, `descripcion`, `barrio_base` (nombre), `radio_km`, `puntuacion_media`, `num_resenas`, `num_trabajos`, `tiempo_respuesta_min`. Solo profesionales `activo`. No toca `perfiles` ni `auth.users`.
- **`public.v_resenas_publicas`** (`security_invoker = true`): reseñas visibles con `autor_nombre_publico`, `puntuacion`, `comentario`, `created_at`, `profesional_id`.
- **`public.buscar_profesionales(tipo_slug, barrio_cliente_id, orden, verificados, puntuacion_min, distancia_max_km, disponible_en, limite, desplazamiento)`** (`STABLE`, `SECURITY INVOKER`): calcula la distancia con Haversine entre los barrios y devuelve las filas de la vista con `distancia_km`. Solo incluye `profesional_servicios` con `activo AND habilitado`.
- **Orden "Recomendados"** (lo que explica `/como-ordenamos`; los pesos están en `configuracion` y no hay posiciones de pago): `0,40·R + 0,25·T + 0,20·D + 0,10·V + 0,05·P`, donde R = puntuación bayesiana normalizada `((5·4,0 + Σ estrellas) / (5 + n) − 1) / 4`; T = `ln(1 + trabajos) / ln(1 + máximo de trabajos del listado)`; D = `1 − min(distancia, 15) / 15`; V = 1 si tiene alguna credencial verificada; P = `1 − min(tiempo de respuesta, 1440) / 1440`. Empates: más trabajos y después `id`.
- **`public.autocompletar(q)`** (`STABLE`): similitud trigram sobre `palabras_clave.termino_norm` con `public.normalizar(q)`, máximo 8 resultados `{tipo, seccion}`. El Route Handler aplica antes el límite por IP.

### A.5 Máquinas de estado

Las transiciones las hacen las funciones de A.6. El trigger `BEFORE UPDATE OF estado` de cada tabla vuelve a comprobar la tabla de transiciones y el actor (`auth.uid()`, `user_role`, o `current_setting('app.actor', true) = 'sistema'`, que solo fijan las funciones del cron y del despachador).

**Trabajo (`trabajos.estado`)**

| De | A | Quién | Cómo y efectos |
|---|---|---|---|
| (nuevo) | `solicitado` | cliente | `enviar_solicitud`: crea trabajo, ticket, conversación, participantes, tarjeta de solicitud, notificación y emails "solicitud enviada" y "nueva solicitud" |
| `solicitado` | `presupuestado` | profesional | `enviar_presupuesto` (fija `primera_respuesta_at` si estaba vacío) |
| `presupuestado` | `presupuestado` | profesional | `enviar_presupuesto` con versión nueva; la anterior pasa a `sustituido` |
| `presupuestado` | `solicitado` | cliente / sistema | `rechazar_presupuesto` (el profesional puede enviar otra versión) / cron: el presupuesto caduca |
| `solicitado` | `rechazado` | profesional | `rechazar_solicitud(motivo)` |
| `solicitado`, `presupuestado` | `cancelado` | cliente | `cancelar_trabajo(motivo)`; el presupuesto vigente pasa a `anulado` |
| `presupuestado` | `aceptado` | cliente | `aceptar_presupuesto(presupuesto_id, direccion_id, metodo_pago_id)`: presupuesto `aceptado`, pago `autorizado`, crea `trabajo_direcciones` y envía la dirección al profesional |
| `aceptado` | `en_curso` | profesional / sistema | `iniciar_trabajo` / cron el día de `fecha_programada` / implícito en el primer `marcar_hecho` |
| `aceptado` | `cancelado` | cliente, profesional o admin | `cancelar_trabajo(motivo)`; el pago pasa a `anulado` |
| `aceptado`, `en_curso` | `en_incidencia` | cliente o profesional | `abrir_incidencia`; detiene la confirmación automática |
| `en_curso` | `hecho` | sistema | al registrarse la segunda confirmación (de usuario, automática a las 72 h o de admin) |
| `en_incidencia` | `en_curso`, `hecho` o `cancelado` | admin | `admin_resolver_incidencia`; con `cancelado`, el pago pasa a `anulado` |
| `hecho` | `pagado` | sistema | captura idempotente en la misma transacción: pago `capturado`, recibo con número correlativo, emails de recibo; `num_trabajos + 1` |
| `pagado` | `valorado` | sistema | al insertarse la reseña |

Estados finales: `valorado`, `rechazado`, `cancelado` (y `pagado` si el cliente nunca valora). Cualquier otra transición se rechaza y queda en `audit_log`.

**Confirmación automática (con un cron al día):** cuando una parte confirma, `plazo_confirmacion_at = now() + 72 h`. El cron confirma la parte que falte en su primera ejecución después del plazo, y envía el aviso en la ejecución anterior. Además, al abrir la pantalla del trabajo el servidor llama a `private.autoconfirmar_si_vencido(trabajo_id)`, así que si alguien entra después de las 72 h no tiene que esperar al cron. La confirmación automática funciona en los dos sentidos.

**Presupuesto:** `enviado → aceptado | rechazado | sustituido | caducado | anulado`. Todos los demás estados son finales. Un presupuesto `aceptado` no cambia nunca.

**Pago:** `autorizado → capturado | anulado | fallido`; `capturado → liquidado | reembolsado`; `liquidado → reembolsado` (solo admin). La liquidación al profesional la hace el cron (`liquidarProfesional` simulado). *Riesgo para Stripe:* una autorización de tarjeta real caduca a los 7 días; con Stripe Connect habrá que cobrar al aceptar y retener los fondos, o volver a autorizar. Está en los próximos pasos.

**Certificado:** `pendiente → verificado | rechazado` (admin); `verificado → caducado` (cron, cuando `caduca_en < hoy`); `verificado → rechazado` (admin, revocación). Cada cambio recalcula `profesional_servicios.habilitado`.

**Foto de galería:** `pendiente → aprobada | rechazada` (admin); `aprobada → rechazada` (admin, retirada). Al aprobar, el servidor copia el archivo al bucket `publico`; al rechazar o retirar, lo borra de ahí.

**Profesional:** `alta_incompleta → activo` (sistema, cuando tiene datos fiscales, barrio, al menos un servicio y las condiciones de profesional aceptadas); `activo ↔ suspendido` (admin); cualquier estado `→ baja` (baja de la cuenta).

**Solicitud:** `pendiente_email → enviada` (cliente, con email confirmado y avisos aceptados). Las que siguen en `pendiente_email` a los 7 días se borran.

**Incidencia:** `abierta → en_revision → resuelta` (admin; también `abierta → resuelta`).

**Email de la outbox:** `pendiente → enviando` (despachador, `SKIP LOCKED`) `→ enviado`, o `→ pendiente` con `intentos + 1` y `proximo_intento_at` más tarde, o `→ fallido` al tercer intento; `pendiente → descartado` si el destinatario dio de baja la cuenta o retiró el consentimiento comercial.

### A.6 Funciones

Todas `SECURITY DEFINER`, `SET search_path = ''`, con comentario. "Límite" indica que llaman a `private.consumir_limite`.

| Función | Ejecutable por | Qué hace |
|---|---|---|
| `crear_solicitud(…)` | authenticated (cliente) | Crea la solicitud en `pendiente_email`; límite |
| `enviar_solicitud(solicitud_id)` | authenticated (cliente con email confirmado y avisos) | Ver A.5; límite |
| `rechazar_solicitud`, `enviar_presupuesto(trabajo_id, datos, partidas jsonb)` | authenticated (profesional del trabajo) | Calcula los totales en SQL; límite en presupuestos |
| `aceptar_presupuesto`, `rechazar_presupuesto`, `cancelar_trabajo` | authenticated (participante según A.5) | |
| `iniciar_trabajo`, `marcar_hecho(trabajo_id)`, `abrir_incidencia` | authenticated (participante) | `marcar_hecho` puede llegar a capturar el pago |
| `crear_resena(trabajo_id, puntuacion, comentario)` | authenticated (cliente) | |
| `enviar_mensaje(conversacion_id, cuerpo)` | authenticated (participante) | Límite; email agrupado al otro participante |
| `reportar(…)`, `bloquear(usuario_id)` | authenticated | Límite en reportes |
| `aceptar_consentimientos(tipos[])`, `retirar_comunicaciones()` | authenticated | Versión vigente desde `configuracion` |
| `completar_onboarding(rol, nombre)` | authenticated sin onboarding | Solo `cliente` o `profesional`, una vez |
| `alta_profesional(…)`, `guardar_datos_fiscales(…)`, `mis_datos_fiscales()` | authenticated (profesional) | |
| `exportar_mis_datos()` | authenticated | JSON con todo lo del usuario: perfil, datos privados, direcciones, consentimientos, solicitudes, trabajos, presupuestos, pagos, recibos, reseñas, **sus** mensajes, notificaciones y datos fiscales enmascarados. De la otra parte solo su nombre público |
| `eliminar_mi_cuenta()` | authenticated | A.10 |
| `emails_de_trabajo(trabajo_id)` | authenticated (participante) | Historial de emails propios del ticket: plantilla, asunto, fecha y estado |
| `config_publica()`, `buscar_profesionales(…)`, `autocompletar(q)` | anon, authenticated | Lectura (`SECURITY INVOKER` las dos últimas) |
| `rate_limit_ip(accion, ip_hmac)` | anon, authenticated | Lo llama el servidor antes de login, registro, recuperación, reenvío y autocompletado |
| `admin_revisar_certificado`, `admin_moderar_foto`, `admin_resolver_incidencia`, `admin_revisar_reporte`, `admin_ocultar_resena`, `admin_suspender_profesional` | authenticated + `private.es_admin()` | Todas registran en `audit_log` |
| `private.cron_*`, `private.reclamar_emails(n)`, `private.registrar_envio`, `private.registrar_evento_email`, `private.purgar_caducados()` | service_role | Cron, despachador y webhook |
| `private.custom_access_token_hook(event)` | supabase_auth_admin | Claims de A.1, punto 5 |
| `private.handle_new_user()`, `private.on_email_confirmado()` | triggers en `auth.users` | Alta (perfil, datos privados, rol, borrador) y email de bienvenida al confirmar (o al crear con Google) |

### A.7 Matriz de permisos (resumen)

| Tabla | anon | cliente | profesional | admin (aal2) | Escrituras de estado |
|---|---|---|---|---|---|
| Catálogo (secciones, tipos, palabras, barrios, certificados exigidos) | S | S | S | S/I/U/D | — |
| `tipos_iva` | — | S | S | S/I/U/D | — |
| `perfiles` | — | S propio y contraparte · U `avatar_path` | ídem | S | trigger / baja |
| `perfiles_privados`, `direcciones`, `metodos_pago` | — | propio | propio | S | — |
| `consentimientos` | — | S/I propio · U `retirado_at` comercial | ídem | S | — |
| `profesionales` | S activos (sin `usuario_id`) | S activos | S/U propio (columnas permitidas) | S | RPC |
| `profesional_servicios`, `zonas_cobertura`, `disponibilidad` | S | S | CRUD propio | S | — |
| `certificados` | S verificados (sin archivo) | ídem | S/I/D propio (pendiente) | S + RPC | RPC admin |
| `galeria_fotos` | S aprobadas | ídem | CRUD propio (sin estado) | S + RPC | RPC admin |
| `solicitudes`, `solicitud_fotos` | — | S propio · fotos I/D | S las suyas enviadas | S | RPC |
| `trabajos`, `tickets`, `conversaciones`, `confirmaciones`, `presupuestos`, `partidas`, `recibos` | — | S participante | S participante | S | RPC |
| `trabajo_direcciones` | — | S | S solo de `aceptado` a `hecho` | S | RPC |
| `pagos` | — | S participante | S participante | S | RPC / cron |
| `pago_movimientos` | — | — | — | S | RPC / cron |
| `resenas` | S visibles | S + RPC | S | S/U visible | RPC |
| `mensajes` | — | S participante + RPC | S participante + RPC | S | RPC |
| `conversacion_participantes` | — | S · U `last_read_at` propio | ídem | S | — |
| `notificaciones` | — | S/U `leida_at` propio | ídem | — | funciones |
| `incidencias` | — | S participante + RPC | ídem | S + RPC | RPC |
| `reportes` | — | RPC | RPC | S/U | RPC |
| `bloqueos` | — | S/I/D propio | ídem | S | — |
| Todo `private` | — | — | — | por el servidor | funciones / servidor |

Todas las políticas: separadas por operación, con `TO anon` o `TO authenticated`, con `WITH CHECK` en `INSERT` y `UPDATE`, y con `(select auth.uid())`, `(select auth.jwt())` y `(select private.mi_profesional_id())` envueltos en subconsulta.

### A.8 Storage, tiempo real e índices

**Buckets** (rutas siempre con nombre UUID generado por el servidor; tipo comprobado por el contenido; `allowed_mime_types` y `file_size_limit` configurados en el bucket):

| Bucket | Público | Contenido | Escribe | Lee |
|---|---|---|---|---|
| `publico` | sí | galería y fotos de perfil **aprobadas** | solo servidor (al aprobar) | todos |
| `pendiente-moderacion` | no | fotos de galería o de perfil sin aprobar | profesional en `{uid}/…` | propio, admin |
| `avatares` | no | avatar del cliente | propio en `{uid}/…` | propio, contraparte (URL firmada) |
| `solicitudes` | no | fotos de la solicitud | cliente en `{uid}/{solicitud_id}/…` | cliente y profesional de la solicitud |
| `trabajos` | no | fotos del trabajo terminado | profesional del trabajo | participantes |
| `documentos-pro` | no | certificados y seguro (PDF, JPEG, PNG) | profesional en `{uid}/…` | propio, admin; URLs firmadas de 5 min |

Riesgo residual documentado: quien suba un archivo directamente a Storage sin pasar por el servidor puede saltarse el borrado de EXIF de **su propia** foto. El bucket limita tipo y tamaño, y la ruta obliga a usar su carpeta.

**Canales de Realtime** (Broadcast privado; políticas sobre `realtime.messages` con `realtime.topic()`):

| Topic | Eventos | Recibir (SELECT) | Enviar (INSERT) |
|---|---|---|---|
| `conversacion:{id}` | `mensaje` (trigger), `escribiendo` (cliente) | participantes | participantes, solo el evento `escribiendo` |
| `usuario:{uid}` | `notificacion` (trigger) | el propio usuario | nadie desde el cliente |

**Índices** (además del índice de cada clave foránea y de los `UNIQUE`; cada uno con un comentario en la migración que explique la consulta que acelera):

- `palabras_clave USING gin (termino_norm gin_trgm_ops)`: autocompletado.
- `profesional_servicios (tipo_profesional_id) WHERE activo AND habilitado`: listado por tipo.
- `profesionales (estado) WHERE estado = 'activo'`: listados y sitemap.
- `disponibilidad (profesional_id, dia_semana)`: filtro de disponibilidad.
- `trabajos (cliente_id, estado)` y `trabajos (profesional_id, estado)`: "Mis trabajos" y "Trabajos activos".
- `trabajos (plazo_confirmacion_at) WHERE estado = 'en_curso'` y `trabajos (fecha_programada) WHERE estado IN ('aceptado','en_curso')`: cron.
- `solicitudes (expira_at) WHERE estado = 'pendiente_email'`: purga.
- `mensajes (conversacion_id, created_at DESC)`: chat.
- `conversacion_participantes (usuario_id)`: bandeja de mensajes y no leídos.
- `notificaciones (usuario_id, created_at DESC)` y `notificaciones (usuario_id) WHERE leida_at IS NULL`: campana y contador.
- `resenas (profesional_id, created_at DESC) WHERE visible`: perfil público.
- `certificados (caduca_en) WHERE estado = 'verificado'` y `certificados (estado) WHERE estado = 'pendiente'`: cron y cola de admin.
- `galeria_fotos (created_at) WHERE estado = 'pendiente'`: cola de moderación.
- `private.email_outbox (proximo_intento_at) WHERE estado IN ('pendiente','fallido')`: despachador.
- `private.audit_log (tabla, registro_id)` y `(created_at)`: consulta de auditoría.
- `private.rate_limits (ventana_inicio)` y `private.moderacion_originales (expira_at)`: purgas.

### A.9 Configuración, plazos de conservación y cron

**Claves de `private.configuracion`** (la semilla y la migración inicial las crean; `COMISION_PCT` del entorno solo da el valor inicial, y el arranque avisa si no coincide):

| Clave | Valor inicial |
|---|---|
| `comision_pct` | 10 |
| `plazo_autoconfirmacion_h` / `aviso_autoconfirmacion_h` | 72 / 24 |
| `email_max_intentos` | 3 |
| `limites` | `{"registro":[5,"1 hour"], "login":[10,"15 minutes"], "recuperar":[3,"1 hour"], "reenviar_email":[3,"1 hour"], "solicitud":[10,"1 day"], "mensaje":[30,"1 minute"], "presupuesto":[20,"1 hour"], "reporte":[5,"1 day"], "autocompletar":[60,"1 minute"], "subida":[30,"1 hour"]}` |
| `pesos_recomendados` | `{"R":0.40,"T":0.25,"D":0.20,"V":0.10,"P":0.05}` |
| `version_condiciones_uso`, `version_privacidad`, `version_avisos_servicio`, `version_comunicaciones_comerciales`, `version_condiciones_profesional` | `"2026-01"` |
| `db_alerta_pct` | 70 |
| `modo_demo` | `false` (solo `true` en staging) |

**Plazos de conservación** (aplicados por `private.purgar_caducados()`):

| Dato | Plazo | Acción |
|---|---|---|
| Solicitudes en `pendiente_email` y usuarios de Auth sin confirmar | 7 días | borrar |
| `moderacion_originales` | 12 meses | borrar |
| `email_outbox` enviados o descartados, y sus `email_eventos` | 12 meses | borrar |
| `trabajo_direcciones` | 12 meses desde `cerrado_at`, `pagado_at` o `valorado_at` | borrar |
| `notificaciones` | 12 meses | borrar |
| `rate_limits` | ventanas de más de 1 día | borrar |
| `emails_capturados` | 30 días | borrar |
| Cuenta dada de baja | inmediato | anonimizar (A.10); el cron borra el usuario de Auth en menos de 24 h |
| `datos_fiscales`, `pagos`, `recibos`, `pago_movimientos` | plazo legal **pendiente del abogado** (valor provisional: 6 años) | conservar; después, borrar los fiscales y anonimizar el resto |
| `audit_log` | igual que los datos fiscales | conservar |

**Tareas del cron** (`/api/cron/tareas`, cada hora en producción y una vez al día en Hobby; un solo Route Handler que llama en orden a funciones idempotentes, cada una con `FOR UPDATE SKIP LOCKED`, y que avisa al monitor de cron al empezar y al terminar): pasar a `en_curso` los trabajos del día; enviar los recordatorios del día siguiente; enviar el recordatorio de solicitud sin responder (24 h) y pasar a `sin_respuesta` las de 48 h; reactivar a los profesionales cuyo `pausado_hasta` ha pasado; avisar a la lista de espera cuando haya profesionales en su zona o tipo; enviar los avisos y hacer las confirmaciones automáticas a las 72 h (con la captura del pago); liquidar los pagos capturados; caducar presupuestos; caducar certificados y avisar de los que caducan en 30 días; reintentar los emails fallidos; borrar de Auth las cuentas dadas de baja (por la API de admin); aplicar los plazos de conservación; medir el tamaño de la base de datos y avisar a partir del 70 %.

### A.10 Baja de cuenta

1. La Server Action borra los archivos del usuario en Storage (avatar, documentos, galería, fotos de solicitudes sin trabajo).
2. Llama a `eliminar_mi_cuenta()`, que **se niega** si hay trabajos en `aceptado`, `en_curso`, `en_incidencia` o `hecho` (hay dinero o un compromiso en marcha) y, si no, en una transacción:
   - borra `perfiles_privados`, `direcciones`, `metodos_pago`, `bloqueos`, `notificaciones`, `disponibilidad`, `zonas_cobertura` y `galeria_fotos`;
   - borra las solicitudes en `pendiente_email`;
   - anonimiza `perfiles` (`nombre_mostrar = 'Usuario eliminado'`, `avatar_path = null`, `baja_at = now()`), `profesionales` (`nombre_publico = 'Usuario eliminado'`, sin descripción ni foto, `slug = 'eliminado-' || id`, `estado = 'baja'`) y `resenas.autor_nombre_publico`;
   - retira los consentimientos y descarta los emails pendientes;
   - en `datos_fiscales` fija `conservar_hasta` si hubo pagos, o borra la fila si no los hubo;
   - registra la baja en `audit_log`.
3. Cierra la sesión. El cron borra el usuario de Auth (y con él el email) en menos de 24 h. Mientras tanto, `proxy.ts` y las funciones rechazan cualquier sesión cuyo perfil tenga `baja_at`.
4. Se conservan anonimizados: trabajos, presupuestos, pagos, recibos, reseñas, mensajes (el autor aparece como "Usuario eliminado") y consentimientos.

### A.11 Riesgos y decisiones abiertas para revisar en la fase 0

- **Un rol por usuario.** Un profesional que quiera contratar a otro necesitaría una segunda cuenta. Ampliarlo a varios roles más adelante es una migración sencilla (`roles_usuario` con PK compuesta y un claim con un array).
- **Triggers en `auth.users`:** comprueba que la versión de Supabase permite `AFTER INSERT/UPDATE` con funciones `SECURITY DEFINER` propiedad de `postgres`, y que el hook está registrado en `supabase/config.toml` y en el panel.
- **Dos implementaciones del filtro de contacto** (TypeScript y SQL): el fichero de casos compartido es lo que impide que se separen. Cualquier caso nuevo va a ese fichero.
- **IVA del 10 %:** los criterios los valida el gestor.
- **IVA de la comisión y figura de comisionista** (en nombre propio o ajeno): pendiente del gestor; el cálculo es configurable (A.12).
- **Autorización de 7 días con Stripe real:** resuelto en la fase 9 cobrando al aceptar y reteniendo los fondos. Hay que revisar los plazos máximos de retención y los contracargos.
- **Plazo legal de conservación de los datos fiscales:** pendiente del abogado (valor provisional de 6 años).
- **Lanzamiento:** con `PAGOS_PROVEEDOR=simulado` solo hay beta cerrada por invitación. El lanzamiento público exige la fase 9 y la checklist de lanzamiento del README.
- **Derecho de desistimiento:** el texto de la casilla y la excepción de las reparaciones urgentes los valida el abogado.
- **Datos de DAC7** (fecha y lugar de nacimiento, domicilio): solo de profesionales, cifrados y únicamente para la declaración. Es una minimización que hay que mantener.
- **Fotos del chat sin moderación previa:** riesgo asumido de que lleven datos de contacto; queda cubierto por el aviso, el botón de reportar y la sanción en las condiciones.

### A.12 Cambios de la v5 que la fase 0 debe integrar en el modelo

Son la intención funcional, no un diseño cerrado. En la fase 0, intégralos en las secciones A.3 a A.9 con el mismo nivel de detalle que el resto (tipos, restricciones, `ON DELETE`, permisos, políticas, índices y transiciones) y señala cualquier problema.

**Enums:**
- `estado_trabajo`: añadir `sin_respuesta` (final). Nueva transición `solicitado → sin_respuesta`, que hace el sistema cuando pasan `plazo_sin_respuesta_h` sin `primera_respuesta_at`.
- `tipo_mensaje`: añadir `imagen`, `tarjeta_visita` y `tarjeta_cambio_fecha`.
- `tipo_consentimiento`: añadir `inicio_antes_desistimiento` y `lista_espera`.
- `motivo_reporte`: añadir `resena_falsa` y `contenido_ilicito`.
- Nuevos: `tipo_presupuesto` (`principal`, `adicional`), `estado_visita` (`propuesta`, `aceptada`, `realizada`, `cancelada`), `estado_cambio_fecha` (`propuesto`, `aceptado`, `rechazado`), `estado_consulta` (`abierta`, `respondida`, `cerrada`), `tipo_decision_moderacion` (`contenido_retirado`, `foto_rechazada`, `resena_oculta`, `cuenta_suspendida`, `cuenta_reactivada`).

**Tablas nuevas:**
- `public.visitas`: `trabajo_id`, `propuesta_por`, `inicio` y `fin` (`timestamptz`), `estado`, `notas` (≤ 500, filtrado). Solo en `solicitado`. Al aceptarla se crea `trabajo_direcciones` con `motivo = 'visita'`. RLS del profesional: ve la dirección desde que acepta la visita hasta 7 días después de `realizada`, salvo que después se acepte un presupuesto.
- `public.cambios_fecha`: `trabajo_id`, `propuesto_por`, `fecha_nueva`, `motivo` (≤ 300, filtrado), `estado`, `respondido_at`. Como máximo uno `propuesto` por trabajo (índice único parcial); al aceptarse se actualiza `trabajos.fecha_programada`.
- `public.mensaje_adjuntos`: `mensaje_id`, `path` (bucket privado nuevo `chat`, `{conversacion_id}/{uuid}.webp`), `ancho`, `alto`. Máximo 5 por mensaje y 50 por conversación (trigger). Lectura: participantes y admin.
- `public.trabajo_facturas`: `trabajo_id`, `subida_por` (profesional del trabajo), `path` (bucket `trabajos`, solo PDF). Lectura: participantes.
- `public.decisiones_moderacion` (declaraciones de motivos de la DSA): `usuario_afectado_id`, `tipo`, `tabla` y `registro_id` del objeto, `motivo` (texto claro), `base` (`condiciones` o `ilegal`), `decidido_por`, `notificada_at`, `recurso_texto`, `recurso_estado`. Lectura: el afectado y admin. La inserta cada RPC de admin que retira contenido o suspende.
- `public.verificaciones_identidad`: `profesional_id`, `archivo_path` (bucket `documentos-pro`, se pone a null y se borra el archivo al decidir), `estado`, `revisado_por`, `revisado_at`, `motivo_rechazo`.
- `private.lista_espera`: `email`, `municipio` o `barrio_id`, `tipo_profesional_id` (nullable), `version_texto`, `avisado_at`, `expira_at` (12 meses). Alta por RPC con Turnstile y límite por IP; `UNIQUE (email, barrio_id, tipo_profesional_id)`.
- `private.consultas_soporte`: `usuario_id` (nullable), `email`, `asunto`, `mensaje` (≤ 2000), `estado`, `respuesta`, `respondida_por`. Conservación: 24 meses.
- `private.invitaciones`: `codigo` (PK), `usado_por`, `usado_at`, `expira_at`. Solo se exigen con `BETA_CERRADA=true`.
- `private.senales_fraude`: `cliente_id`, `profesional_id`, `tipo` (`misma_ip`, `mismo_metodo_pago`, `misma_huella`), `detalle`. Se comparan los HMAC de IP del registro y el `proveedor_ref` del método de pago. Si hay señal, la reseña de ese par se crea con `visible = false` y queda pendiente de revisión.

**Columnas nuevas:**
- `presupuestos`: `tipo tipo_presupuesto default 'principal'` y `presupuesto_principal_id` (FK, obligatorio si es `adicional`). Los índices únicos parciales de "como máximo uno aceptado o enviado" pasan a aplicarse solo a `tipo = 'principal'`. Un adicional solo se puede enviar con el trabajo en `aceptado` o `en_curso`, y al aceptarse añade una autorización por su importe.
- `pagos`: `importe_final_cent` (tras incidencia o adicionales), `reembolsado_cent`, `comision_base_cent`, `comision_iva_cent` y `comision_iva_pct` (foto fija), con los `CHECK` ajustados al importe final.
- `incidencias`: `importe_final_cent`, que fija el admin al resolver.
- `resenas`: `respuesta` (≤ 1000, filtrada), `respondida_at` y `respuesta_visible`. RPC `responder_resena`, que solo puede usar una vez el profesional del trabajo.
- `reportes`: `resena_id`, `galeria_foto_id`, `profesional_id` y `mensaje_adjunto_id` (FK **SET NULL**); `reportado_por` pasa a ser nullable para las denuncias sin cuenta, con `email_contacto` e `ip_hmac`.
- `profesionales`: `pausado_hasta date`, `identidad_verificada_at`, `stripe_account_id` (fase 9), `num_sin_respuesta` y `num_cancelaciones` (trigger, protegidas). El término P de "Recomendados" pasa a combinar el tiempo de respuesta y la tasa de respuesta.
- `perfiles`: `suspendido_at` y `suspension_motivo` (protegidas) para cualquier usuario.
- `trabajos`: `recordatorio_sin_respuesta_at`, `copiado_de_trabajo_id` (FK **SET NULL**, para "Enviar a otro profesional") y `cancelacion_tardia boolean`.
- `datos_fiscales`: `datos_dac7_cifrado bytea` (JSON cifrado con domicilio, fecha y lugar de nacimiento; mismo esquema de cifrado que el NIF).

**Funciones nuevas:** `proponer_visita`, `responder_visita`, `marcar_visita_realizada`, `proponer_cambio_fecha`, `responder_cambio_fecha`, `enviar_presupuesto_adicional`, `aceptar_presupuesto_adicional`, `reenviar_solicitud(trabajo_id, profesional_id)`, `responder_resena`, `pausar_solicitudes(hasta)`, `denunciar(…)` (anon y authenticated, con límite por IP), `apuntarse_lista_espera`, `crear_consulta`, `usar_invitacion`, `admin_suspender_usuario`, `admin_reactivar_usuario`, `admin_reembolsar(pago_id, importe)`, `admin_verificar_identidad`, `admin_moderar_respuesta_resena`, `admin_metricas(desde, hasta)` (solo agregados) y `admin_exportar_dac7(anio, trimestre)` (servidor). Todas siguen las reglas de A.1, punto 1.

**Configuración nueva:** `plazo_recordatorio_sin_respuesta_h` (24), `plazo_sin_respuesta_h` (48), `plazo_cancelacion_gratuita_h` (24), `comision_iva_pct` (21), `comision_incluye_iva` (true, pendiente del gestor), `seguro_rc_obligatorio` (false), `max_fotos_chat_mensaje` (5), `max_fotos_chat_conversacion` (50) y `retencion_lista_espera_meses` (12). Límites nuevos en `limites`: `denuncia`, `lista_espera`, `consulta`, `visita` y `cambio_fecha`.

**Plazos de conservación nuevos:** fotos del chat y facturas subidas, 12 meses desde el cierre del trabajo (las facturas, el plazo fiscal que indique el abogado); imagen del DNI, se borra al decidir; lista de espera, al avisar o a los 12 meses; consultas de soporte, 24 meses; `decisiones_moderacion`, 6 años (provisional, pendiente del abogado); señales de fraude, 24 meses.
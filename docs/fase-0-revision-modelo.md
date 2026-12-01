# Fase 0: revisión del modelo de datos (Anexo A, v1 → v2)

Estado: **aprobada el 1 de diciembre de 2026, con todas las recomendaciones de la sección 1 (D1 a D9)**. Todo está consolidado en `docs/modelo-datos.md` (v2), que es la referencia de las migraciones de la fase 1b. Este documento se conserva como registro de los motivos.

Cómo leerlo:

1. **Decisiones que necesito de ti** (sección 1): cada una con mi recomendación.
2. **Cambios críticos** (sección 2): errores que harían fallar una regla de seguridad o un test de la especificación tal como está escrita.
3. **Cambios importantes** (sección 3) y **menores** (sección 4).
4. **Integración de A.12** (sección 5): tablas, columnas, enums y funciones nuevas con el mismo nivel de detalle que A.4.
5. **Máquinas de estado, configuración y plazos actualizados** (secciones 6 y 7).
6. **Diagrama ER v2** (sección 8) y **riesgos residuales** (sección 9).

Cada cambio lleva un código (C = crítico, I = importante, M = menor, D = decisión) para que puedas aprobarlos o rechazarlos uno a uno.

---

## 0. Antes de nada: entorno

- **La carpeta no es un repositorio propio.** `C:\Dev\webServicios` está dentro de un repositorio Git que empieza en `C:\Dev` (rama `master`, sin remoto y con muchos cambios preparados de otros proyectos). Si hago commits desde aquí, irían a ese repositorio. El repositorio de GitHub `carmonaa0116/webServicios` está vacío. Propuesta: `git init` dentro de `C:\Dev\webServicios`, rama `main`, remoto a GitHub, primer commit con `CLAUDE.md` y `docs/`, y la rama `fase-0` con este documento. No toco nada de `C:\Dev`; el repositorio de fuera verá `webServicios/` como carpeta sin seguimiento y puedes añadirla a su `.gitignore` si quieres. **No lo hago hasta que me lo confirmes.**
- **Herramientas:** Node 22.20 (válido para Next.js 16) y Docker 28.4 instalados. **Faltan `pnpm` y la CLI de Supabase.** Para la fase 1a: `corepack enable; corepack prepare pnpm@latest --activate` y la CLI de Supabase como dependencia de desarrollo (`pnpm add -D supabase`), así la versión queda fijada en el lockfile, que es lo que exige la comprobación de `db advisors` con versión fijada. Antes de la 1b comprobaré que Docker Desktop está arrancado.

---

## 1. Decisiones que necesito de ti

| Código | Pregunta | Recomendación |
|---|---|---|
| **D1** | La secret key solo se permite en **cuatro usos** (12.2). Las operaciones con el proveedor de pagos (capturar, reembolsar, liquidar y, en la fase 9, el webhook de Stripe) no caben en ninguno (ver C2). ¿Amplío la lista a **cinco**, con un "procesador de pagos" en un módulo `server-only`? | **Sí.** La fase 9 lo necesita de todos modos para `/api/webhooks/stripe`. Habría que actualizar `CLAUDE.md` y la sección 12.2. |
| **D2** | Las RPC que puede llamar `anon` y que escriben (`denunciar`, `apuntarse_lista_espera`, `crear_consulta` sin cuenta y `rate_limit_ip`) se pueden invocar directamente por la Data API saltándose Turnstile (ver C5). ¿Firma HMAC del servidor verificada en Postgres, o llamarlas solo desde el servidor con la secret key? | **Firma HMAC** (`SERVER_RPC_SECRET`): no amplía los usos de la secret key. Coste: ese secreto también vive en `private` (si se filtrara, solo permitiría saltarse Turnstile y los límites, no leer datos). |
| **D3** | ¿Hace falta la **identidad verificada** por un admin para que un profesional pase a `activo` y aparezca en los listados? Hoy solo se exigen datos fiscales, barrio, un servicio y las condiciones. | **Sí.** Da confianza al cliente, asegura que los datos de DAC7 son de una persona real y frena cuentas falsas. En la fase 9 lo sustituye la verificación de Stripe. |
| **D4** | Con barrio elegido, ¿el listado **excluye** a los profesionales que no cubren ese barrio (fuera de su `radio_km` y no incluido en `zonas_cobertura`)? | **Sí.** Si no, el cliente pide presupuesto a quien no va a ir y esa solicitud acaba en `sin_respuesta`, que además penaliza al profesional. |
| **D5** | ¿Se retiene el dinero unos días entre el cobro y la **liquidación** al profesional? Hoy el cron liquida al momento, así que una reclamación posterior al pago ya no se puede reembolsar del dinero retenido. | **Sí: `dias_retencion_liquidacion` configurable, con un valor inicial de 3 días.** Con pagos simulados no cambia nada; con Stripe es lo que protege al cliente (y hay que encajarlo con los plazos de retención de Stripe en la fase 9). |
| **D6** | Comisión: la sección 0 dice "comisión a 0" en beta, pero la demo de la 14.5 enseña el desglose del 10 %. | **10 % en staging y en la demo** (para ver el desglose) y **0 % en la beta cerrada de producción**. Se fija en `configuracion.comision_pct` por entorno. |
| **D7** | Si un usuario **bloquea** a otro con un trabajo aceptado y dinero retenido, ¿se corta el chat? | **No.** El bloqueo impide solicitudes y conversaciones nuevas, pero el chat de un trabajo en `aceptado`, `en_curso`, `en_incidencia` o `hecho` sigue abierto (si no, nadie puede terminar el trabajo). Al bloquear en ese caso se ofrece "Tengo un problema" o "Reportar". |
| **D8** | **Teléfono del cliente** (sección 5): en el MVP no hay ningún canal que lo use (ni SMS, ni WhatsApp, ni llamadas enmascaradas). | **No recogerlo en el MVP** (minimización del RGPD). La columna se añade cuando haya un uso (migración sencilla). Si prefieres tenerlo ya, se queda opcional y la finalidad tiene que estar explicada en `/privacidad`. |
| **D9** | Un trabajo cuyo presupuesto se rechaza o caduca vuelve a `solicitado` y puede quedarse así para siempre (ver I3). | **Cancelación automática por inactividad** a los 30 días sin presupuesto vigente (`plazo_inactividad_dias`), con un email a los dos. |

Pendientes de abogado o gestor (no los decido yo, pero dejo un valor provisional): conservación de los mensajes del chat y de las fotos del trabajo (I25), plazo legal de los datos fiscales (ya estaba), IVA de la comisión (ya estaba).

---

## 2. Cambios críticos

### C1. Postgres no tiene transacciones autónomas: `private.registrar_rechazo()` no se puede hacer como está descrito

**Problema.** A.4 (`audit_log`) dice que las transiciones rechazadas se registran "en una transacción nueva" y que después se relanza el error. En PL/pgSQL eso no existe (haría falta `dblink` contra la propia base, guardando credenciales, o `pg_background`, que Supabase no ofrece). Si se relanza la excepción, el `INSERT` en `audit_log` se deshace con todo lo demás, y el test de la fase 6 ("transiciones no permitidas rechazadas y registradas en `audit_log`") no puede pasar.

**Cambio.**
- Las RPC de negocio hacen su trabajo dentro de un bloque `BEGIN … EXCEPTION WHEN …` (una subtransacción). Si la transición no es válida, se deshace solo la subtransacción, se escribe en `audit_log` (`accion = 'transicion_rechazada'`) y la función **devuelve** un resultado de error en lugar de lanzar la excepción. La transacción exterior hace commit con la fila de auditoría y sin ningún otro cambio.
- Convención para todas las RPC de A.6: devuelven `jsonb` con `{ "ok": true, … }` o `{ "ok": false, "codigo": "TRANSICION_NO_PERMITIDA" | "RATE_LIMIT" | "NO_AUTORIZADO" | … }`. La Server Action convierte el código en el mensaje amable (y en un 429 para `RATE_LIMIT`).
- Los triggers `BEFORE UPDATE` de las máquinas de estado siguen **lanzando** excepción (son la segunda barrera y solo se alcanzan si una función tiene un fallo, porque `authenticated` no tiene `UPDATE` sobre esas tablas). Ese caso no queda en `audit_log`, pero sí en Sentry a través de la Server Action.

### C2. Las operaciones del proveedor de pagos no pueden ir dentro de una transacción SQL

**Problema.** A.5 dice que `hecho → pagado` captura el pago "en la misma transacción" que la segunda confirmación, dentro de `marcar_hecho` (una función SQL `SECURITY DEFINER`). Pero `PaymentProvider` es código TypeScript del servidor y, con Stripe, una llamada HTTP externa. Una función SQL no puede llamarlo, y si la Server Action llamara al proveedor y luego a una RPC "registrar_captura" con la sesión del usuario, un cliente hostil podría llamar a esa RPC directamente y declarar un cobro que no ha ocurrido.

**Cambio.**
- Nueva cola `private.pago_operaciones` (detalle en 5.2), con el mismo patrón que `email_outbox`: la transacción de negocio **encola** la operación (`captura`, `reembolso`, `liquidacion`, `anulacion`) con su clave de idempotencia, y el **procesador de pagos** (`lib/server/pagos/procesador.ts`, `server-only`, ejecutado con `after()` y con el cron) la toma con `FOR UPDATE SKIP LOCKED`, llama al `PaymentProvider` y registra el resultado con `private.registrar_operacion_pago()`. Esa función, en una transacción: pasa el pago a `capturado`, asigna el número de recibo, crea el recibo, pasa el trabajo a `pagado`, suma `num_trabajos`, encola los emails y escribe `pago_movimientos` y `audit_log`.
- `hecho` deja de ser un estado de paso: el trabajo está en `hecho` mientras la captura está en la cola. Si la captura falla tres veces, el pago pasa a `fallido` y aparece una alerta en `/admin`.
- Requiere **D1** (quinto uso de la secret key). La autorización al aceptar el presupuesto sigue siendo síncrona con el proveedor `simulado` (no sale de Postgres); en la fase 9 se rediseña con Stripe (cobro al aceptar y confirmación por webhook).

### C3. Los permisos por columna son por rol, no por fila

**Problema.** En Postgres, `GRANT SELECT (columnas)` se concede a un rol (`anon`, `authenticated`) y vale para todas las filas que deje ver RLS. No se puede dar "todas las columnas al propietario y solo algunas a los demás" si los dos son `authenticated`. Varias tablas de A.4 lo dan por hecho:

| Tabla | Qué dice A.4 | Qué pasaría |
|---|---|---|
| `certificados` | `authenticated` solo ve `id`, `profesional_id`, `tipo_certificado_id` y `estado` de los verificados; el propietario lo ve todo | O el propietario no puede leer su `archivo_path` y su `motivo_rechazo`, o cualquier usuario con sesión lee el número de registro y la ruta del archivo de todos los certificados verificados |
| `resenas` | `cliente_id` oculto para `anon` | Cualquier usuario con sesión lee el `cliente_id` de todas las reseñas visibles y puede enlazar a los autores |
| `perfiles` | La contraparte solo ve `nombre_mostrar` y `avatar_path` | La contraparte lee también `email_estado`, `baja_at` y (con A.12) `suspension_motivo` |
| `galeria_fotos` | Otros no ven `path_pendiente` | Igual que arriba |

**Cambio (patrón "tabla privada + proyección pública").**
- `certificados`: SELECT solo para el propietario y el admin (todas las columnas). Las insignias públicas salen de una tabla nueva `public.profesional_insignias` (5.1), mantenida por un trigger cuando un certificado pasa a `verificado`, `caducado` o `rechazado`. Lectura para todos.
- `resenas`: ni `anon` ni `authenticated` reciben `SELECT` sobre `cliente_id`. Quien necesita saber el cliente (participantes y admin) lo obtiene de `trabajos.cliente_id`.
- `perfiles`: `authenticated` solo recibe `SELECT (id, nombre_mostrar, avatar_path)`. Los datos de la propia cuenta (`onboarding_completado`, `email_estado`, `suspendido_at`, `baja_at`) se leen con la RPC `public.mi_cuenta()` (y los que necesita `proxy.ts` van en el JWT). Se **elimina** `perfiles.suspension_motivo` de A.12: el motivo ya está en `decisiones_moderacion`.
- `profesionales`: además de `usuario_id`, `resp_suma_min` y `resp_n`, se ocultan a `anon` y `authenticated` `num_sin_respuesta`, `num_cancelaciones`, `num_solicitudes` y `stripe_account_id`. El profesional lee lo suyo con `public.mi_profesional()`.
- `galeria_fotos`: `path_pendiente`, `motivo_rechazo` y `revisado_por` no se conceden; el profesional ve sus fotos pendientes con `public.mi_galeria()`.
- Convención para el código: **nunca `select('*')`** con supabase-js, porque falla si hay columnas sin permiso. Siempre la lista de columnas.

### C4. Permisos por defecto de Supabase y de Postgres

**Problema.** En un proyecto de Supabase, las tablas nuevas de `public` heredan por defecto todos los privilegios para `anon` y `authenticated`, y en Postgres toda función nueva tiene `EXECUTE` para `PUBLIC`. Si una migración olvida un `REVOKE`, RLS sigue protegiendo las filas, pero los permisos por columna (C3) y las tablas "solo RPC" (A.1, punto 1) dejan de cumplirse sin que nada avise.

**Cambio.**
- Primera migración: `ALTER DEFAULT PRIVILEGES … REVOKE ALL ON TABLES` y `REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated` en `public` y `private`. Cada tabla y función concede después exactamente lo que dice la matriz.
- `GRANT USAGE ON SCHEMA private TO anon, authenticated` es necesario para que las políticas puedan llamar a `private.es_admin()` y `private.mi_profesional_id()`, con `EXECUTE` solo sobre esas funciones auxiliares. Ninguna tabla de `private` tiene permisos para esos roles, y `private` no está entre los esquemas expuestos por la Data API.
- **RLS activada también en todas las tablas de `private`**, sin políticas: no cuesta nada y es una barrera más si algún día se concede un permiso por error.
- Test nuevo en la 1b: compara los privilegios reales (`information_schema.role_table_grants`, `column_privileges` y `routine_privileges`) con una lista esperada commiteada. Cualquier permiso no previsto hace fallar el test.

### C5. Las RPC anónimas que escriben se pueden llamar saltándose Turnstile

**Problema.** `denunciar(…)`, `apuntarse_lista_espera`, `crear_consulta` (sin cuenta) y `rate_limit_ip(accion, ip_hmac)` se pueden ejecutar con la publishable key directamente contra `/rest/v1/rpc/…`. Turnstile solo se valida en la Server Action, y el `ip_hmac` lo pone quien llama: se puede inventar uno distinto en cada petición para no agotar nunca el límite, o llenar `rate_limits` de basura (500 MB en el plan gratuito).

**Cambio (según D2).** Esas funciones reciben un parámetro `firma` = HMAC-SHA256 de `accion | ip_hmac | ventana de 5 minutos | hash del contenido`, calculado por el servidor con `SERVER_RPC_SECRET` **después** de validar Turnstile. Postgres lo verifica con `extensions.hmac()` contra el secreto guardado en `private.configuracion` (clave no pública). Sin firma válida, la función devuelve `NO_AUTORIZADO` sin escribir nada. `autocompletar` (solo lectura) se queda sin firma; el riesgo residual se documenta en la sección 9.

### C6. Consentimiento de desistimiento por trabajo frente al índice único

**Problema.** `inicio_antes_desistimiento` se acepta **una vez por cada presupuesto aceptado**, pero `consentimientos` tiene un índice único `(usuario_id, tipo, version) WHERE retirado_at IS NULL`. El segundo trabajo de un mismo cliente fallaría al aceptar el presupuesto.

**Cambio.**
- Columna nueva `consentimientos.trabajo_id uuid` (FK `trabajos` **RESTRICT**, con índice), con `CHECK ((tipo = 'inicio_antes_desistimiento') = (trabajo_id IS NOT NULL))`.
- El índice único pasa a ser `(usuario_id, tipo, version) WHERE retirado_at IS NULL AND trabajo_id IS NULL`, y se añade `UNIQUE (trabajo_id, tipo) WHERE trabajo_id IS NOT NULL`.
- La política de `INSERT` directo solo admite `condiciones_uso`, `avisos_servicio`, `comunicaciones_comerciales` y `condiciones_profesional`. El de desistimiento lo inserta solo `aceptar_presupuesto` (y no se pide si la urgencia es `hoy`, por la excepción de las reparaciones urgentes; queda anotado en el trabajo).
- `origen` admite además `'aceptar_presupuesto'`.
- `lista_espera` **no** se añade a `tipo_consentimiento`: quien se apunta puede no tener cuenta y `consentimientos.usuario_id` es obligatorio. La prueba del consentimiento (versión del texto y fecha) va en la propia fila de `private.lista_espera`.

### C7. El filtro de contacto se ejecuta antes que el `CHECK` de longitud

**Problema.** A.1 (punto 8) dice que el filtro SQL se aplica "después del `CHECK` de longitud". En Postgres el orden es el contrario: primero los triggers `BEFORE`, después las restricciones. Una entrada enorme llegaría a las expresiones regulares antes de que nada la limite, que es justo lo que se quiere evitar con el límite de longitud (ReDoS y CPU).

**Cambio.**
- `private.filtrar_contacto()` comprueba la longitud de cada columna (los límites le llegan como argumentos del trigger) **antes** de aplicar ninguna expresión regular, y lanza `VALOR_DEMASIADO_LARGO` si se supera.
- La sustitución por "•••• oculto" puede alargar el texto (por ejemplo, `a@b.es` tiene 6 caracteres). Por eso el límite de la especificación se aplica al **texto original** en el trigger, y el `CHECK` de la columna queda como tope de seguridad en el doble de ese límite.

---

## 3. Cambios importantes

### I1. Un tipo de profesional puede estar en varias secciones

"Albañil" está en Cocina y baño, Paredes y suelos y Tejado y fachada; "electricista autorizado" se solapa con "electricista". Con `tipos_profesional.seccion_id` habría tres filas "albañil" con slugs distintos y la página `/ciudad-real/albanil` no sabría cuál usar. **Cambio:** se quita `seccion_id` y se añade la tabla `public.seccion_tipos (seccion_id, tipo_profesional_id, orden)` (5.1). El slug del tipo sigue siendo único y la sección filtra por los tipos que agrupa.

### I2. `email_outbox`: destinatarios sin cuenta, envíos atascados y minimización

- **Destinatarios sin cuenta.** La lista de espera, quien denuncia sin cuenta y las consultas de soporte sin cuenta reciben emails, pero el outbox solo guarda `destinatario_id` (un usuario). Se añaden `destinatario_tipo tipo_destinatario` (`usuario`, `lista_espera`, `denuncia`, `consulta`) y `destinatario_ref uuid`, con `CHECK` de que uno y otro casan. El despachador resuelve el email en el momento del envío desde esa fila, como ya hacía con Auth. Se mantiene el principio de no copiar el email al outbox.
- **Envíos atascados.** Si la función muere después de pasar una fila a `enviando`, la fila se queda ahí para siempre. Se añade `reclamado_at`: el despachador recupera las filas en `enviando` con más de 10 minutos.
- **Doble envío.** Si Resend envía pero falla el `UPDATE` posterior, el reintento duplicaría el email. Se envía la cabecera `Idempotency-Key` de Resend con la clave de idempotencia del outbox.
- **`intentos CHECK BETWEEN 0 AND 3`** choca con `email_max_intentos` configurable. Pasa a `CHECK (intentos >= 0)` y el máximo lo aplica la función.
- **Minimización.** `datos` puede llevar la dirección exacta (email de presupuesto aceptado) y se conservaría 12 meses. Se vacía `datos` a los 30 días de enviado; se mantienen plantilla, asunto, fechas y estado para el historial del ticket.
- El índice del despachador queda `(proximo_intento_at) WHERE estado = 'pendiente'` (`fallido` es final).

### I3. Trabajos que se quedan en `solicitado` para siempre

Tras `rechazar_presupuesto` o la caducidad del presupuesto, el trabajo vuelve a `solicitado` con `primera_respuesta_at` ya puesto, así que no le aplica la regla de las 48 h y puede quedarse abierto indefinidamente (con su conversación, sus fotos y, si hubo visita, la dirección). **Cambio (D9):** nueva transición del sistema `solicitado | presupuestado → cancelado` tras `plazo_inactividad_dias` (30) sin presupuesto vigente ni visita pendiente, con `motivo_cierre = 'inactividad'` y email a los dos.

### I4. Importes del pago con adicionales, incidencias y reembolsos

A.12 añade columnas sueltas; las ordeno con reglas que la base de datos pueda comprobar:

| Columna | Significado |
|---|---|
| `importe_autorizado_cent` | suma de los presupuestos aceptados (principal + adicionales) |
| `importe_final_cent` | lo que se captura: igual que el autorizado, o menos si una incidencia lo fija; `CHECK (importe_final_cent <= importe_autorizado_cent)` |
| `reembolsado_cent` | `CHECK (reembolsado_cent BETWEEN 0 AND importe_final_cent)` |
| `comision_pct`, `comision_iva_pct`, `comision_incluye_iva` | foto fija |
| `comision_cent`, `comision_base_cent`, `comision_iva_cent` | `CHECK (comision_base_cent + comision_iva_cent = comision_cent)` |
| `neto_profesional_cent` | `CHECK (comision_cent + neto_profesional_cent = importe_final_cent - reembolsado_cent)` |

- Fórmulas (todo en `numeric` y redondeo al final, al alza desde la mitad), sobre `importe_neto = importe_final − reembolsado`:
  - si `comision_incluye_iva`: `comision = round(neto × pct / 100)`; `comision_base = round(comision × 100 / (100 + iva_pct))`; `comision_iva = comision − comision_base`;
  - si no: `comision_base = round(neto × pct / 100)`; `comision_iva = round(comision_base × iva_pct / 100)`; `comision = base + iva`.
- Antes de capturar, el importe final y la comisión se pueden recalcular (incidencia). Después, un reembolso parcial recalcula la comisión con la misma foto fija de porcentajes y queda en `pago_movimientos` y `audit_log`.
- `pago_movimientos` gana `presupuesto_id` (FK **RESTRICT**, nullable): cada autorización de un presupuesto adicional es su propio movimiento, con su `proveedor_ref`. Así, en la fase 9 (un cargo de Stripe por adicional) no hace falta cambiar la relación "un pago por trabajo".
- `estado_pago = 'reembolsado'` solo cuando `reembolsado_cent = importe_final_cent`. Un reembolso parcial no cambia el estado.
- La liquidación respeta `dias_retencion_liquidacion` (D5).

### I5. Dirección compartida para visitas y para trabajos

`trabajo_direcciones` tiene PK `trabajo_id`, pero A.12 la crea al aceptar una visita y otra vez al aceptar el presupuesto. **Cambio:**
- Columna `motivo` (`'visita' | 'presupuesto'`). Al aceptar el presupuesto se actualiza la fila (dirección elegida y `motivo = 'presupuesto'`). Es el único `UPDATE` permitido y lo hace la RPC.
- La regla de visibilidad para el profesional va en una función `private.pro_ve_direccion(trabajo_id)` (`STABLE`, `SECURITY DEFINER`), que se usa en la política: la ve si el trabajo está en `aceptado`, `en_curso`, `en_incidencia` o `hecho`, **o** si hay una visita `aceptada` o una `realizada` hace menos de 7 días y el trabajo sigue en `solicitado` o `presupuestado`.
- `responder_visita` recibe `direccion_id` cuando el cliente acepta.

### I6. Suspensión: una sola fuente de verdad

A.12 añade `perfiles.suspendido_at` y ya existía `profesionales.estado = 'suspendido'`. **Cambio:** `admin_suspender_usuario` (sustituye a `admin_suspender_profesional`) fija `perfiles.suspendido_at` y, si es profesional, `profesionales.estado = 'suspendido'`, en la misma transacción. Además crea la `decision_moderacion`, cancela (sistema) sus trabajos en `solicitado` o `presupuestado` avisando a la otra parte, y deja los trabajos con dinero en marcha para que el admin los resuelva (aparecen en `/admin`). El bloqueo en Auth (`ban_duration`) lo hace el servidor (uso "tareas de admin"). `admin_reactivar_usuario` hace lo contrario.

### I7. Bajas, cuentas sin confirmar y `auth.users`

- **Baja con trabajos abiertos:** `eliminar_mi_cuenta()` cancela (sistema) los trabajos en `solicitado` o `presupuestado` y avisa a la otra parte (hoy no dice qué pasa con ellos).
- **Cuentas sin confirmar a los 7 días** (y las descartadas por el identity linking de Google, 6.2): no hay nada que anonimizar, así que se borra todo, incluidos sus `consentimientos`. Como `consentimientos.usuario_id` es `RESTRICT`, la purga los borra explícitamente antes que el perfil. Lo hace un trigger nuevo `private.on_auth_user_deleted()` (`AFTER DELETE` en `auth.users`): si el usuario nunca confirmó, borra perfil y dependencias; si ya estaba dado de baja, no hace nada; si no (borrado manual desde el panel), aplica la anonimización de A.10 para no dejar perfiles huérfanos.
- **Borrador en los metadatos (A.1, punto 6):**
  - un trigger `AFTER INSERT` no puede modificar la fila insertada, así que el borrador se procesa y se quita de `raw_user_meta_data` en un trigger `BEFORE INSERT`;
  - si el borrador no es válido, **se descarta y no se lanza error** (un error ahí bloquea el registro con un mensaje genérico de Supabase);
  - el usuario puede cambiar `user_metadata` después con `updateUser`, así que el rol y el borrador se leen **solo** en el alta y nunca después.
- **Google sin nombre:** `perfiles_privados.nombre` es `NOT NULL`, pero en el primer acceso con Google puede no venir. Pasa a nullable hasta el onboarding; `nombre_mostrar` vale "Usuario" mientras tanto y `onboarding_ok` exige el nombre.

### I8. Año del ticket y del recibo en hora de Madrid

`TK-AAAA` y `RC-AAAA` deben usar `extract(year from now() AT TIME ZONE 'Europe/Madrid')`. En UTC, un cobro del 1 de enero a las 00:30 en Madrid saldría con el año anterior, y la numeración por año del recibo (que puede acabar siendo de facturas) quedaría mal.

### I9. Término P de "Recomendados" con tasa de respuesta

Para la tasa de respuesta hace falta el denominador. **Cambio:** `profesionales.num_solicitudes` (solicitudes recibidas, trigger, protegida). P pasa a ser `0,5·(1 − min(t, 1440)/1440) + 0,5·(1 − (num_sin_respuesta + 1)/(num_solicitudes + 2))`. El `+1/+2` (suavizado de Laplace) evita que un profesional nuevo con una sola solicitud sin respuesta caiga a cero. Los pesos siguen en `configuracion`, y `/como-ordenamos` lo explica.

### I10. Verificación de identidad (si apruebas D3)

- Enum nuevo `estado_verificacion` (`pendiente`, `verificada`, `rechazada`) para `verificaciones_identidad`.
- La transición `alta_incompleta → activo` exige además `identidad_verificada_at IS NOT NULL`.
- `profesionales.identidad_verificada boolean` (trigger, protegida) es lo que se muestra en público; la fecha no se expone.
- `seguro_rc_obligatorio = true` añade como requisito un certificado `es_seguro` verificado y en vigor.

### I11. `habilitado` se recalcula también cuando cambia el catálogo

Hoy solo se recalcula cuando cambia un certificado. También tiene que recalcularse al cambiar `tipo_profesional_certificados` (un admin añade un certificado obligatorio a un tipo), `tipos_profesional.requiere_habilitacion` y `seguro_rc_obligatorio`, y cuando el cron caduca certificados.

### I12. Modo vacaciones sin tarea de cron

A.9 incluye "reactivar a los profesionales cuyo `pausado_hasta` ha pasado", pero la pausa no es un estado: basta con que el listado y `enviar_solicitud` comprueben `pausado_hasta IS NULL OR pausado_hasta < hoy (Madrid)`. Se quita esa tarea del cron y no hay nada que pueda quedarse desincronizado. `CHECK (pausado_hasta > created_at::date)` y como máximo 180 días vista (lo comprueba la RPC).

### I13. Lista de espera fuera de la zona

"Aún no llegamos a tu zona" afecta precisamente a quien no está en `barrios`, así que `barrio_id` no puede ser obligatorio. **Cambio:** `barrio_id` nullable y `municipio_texto` (≤ 80) para fuera de la zona, con `CHECK (barrio_id IS NOT NULL OR municipio_texto IS NOT NULL)`. Email normalizado en minúsculas. Unicidad con `UNIQUE NULLS NOT DISTINCT (email, barrio_id, municipio_texto, tipo_profesional_id)` (Postgres 15 o posterior; Supabase usa 15 o 17).

### I14. Recurso de las decisiones de moderación

Una cuenta suspendida tiene la sesión bloqueada, así que no puede recurrir desde la web. **Cambio:** el email de la declaración de motivos enlaza a `/contacto?decision={id}` (formulario sin cuenta, con Turnstile). `consultas_soporte.decision_id` (FK **SET NULL**) liga el recurso, y `decisiones_moderacion.recurso_estado` usa el enum nuevo `estado_recurso` (`pendiente`, `estimado`, `desestimado`). Lo resuelve el admin con `admin_resolver_recurso`.

### I15. Señales de fraude: falta guardar la huella del registro

`senales_fraude` compara "los HMAC de IP del registro", pero ninguna tabla los guarda. **Cambio:** `private.huellas_registro (usuario_id, ip_hmac, created_at)`, que rellena el servidor en el registro y en el primer acceso con Google. Conservación: 24 meses. En la fase 9, "mismo método de pago" debe compararse por la huella de tarjeta de Stripe (`card.fingerprint`), no por `proveedor_ref`, que es distinto en cada tarjeta guardada; se añadirá `metodos_pago.huella` entonces. El uso de huellas de IP seudonimizadas para prevenir fraude tiene que constar en `/privacidad` (interés legítimo).

### I16. Invitaciones de la beta

- La invitación se exige en el **onboarding**, no en `signUp`: así funciona igual con email y con Google, y un error no bloquea el registro de Auth. Claim nuevo `invitacion_ok`; `proxy.ts` lleva a `/bienvenida/invitacion` mientras falte.
- `BETA_CERRADA` es una variable de entorno que Postgres no ve: se añade `configuracion.beta_cerrada`, y el arranque avisa si no coinciden.
- `private.invitaciones` con `usos_max smallint default 1` y `usos smallint` (`CHECK (usos <= usos_max)`), y el uso en `private.invitacion_usos (codigo, usuario_id)`. Códigos aleatorios de al menos 12 caracteres sin ambigüedades (sin 0/O ni 1/l).

### I17. Presupuestos adicionales: reglas que faltan

- Como máximo un adicional `enviado` a la vez por trabajo (índice único parcial).
- No se puede enviar un adicional después de la primera confirmación de "hecho".
- Si hay un adicional `enviado` cuando el trabajo pasa a `hecho`, pasa a `anulado` automáticamente (no se cobra).
- La numeración de versiones es común (`UNIQUE (trabajo_id, version)`).
- `CHECK ((tipo = 'adicional') = (presupuesto_principal_id IS NOT NULL))`.

### I18. Cambios de fecha y visitas: estados y caducidad

- `estado_visita` añade `rechazada`. Una contrapropuesta del cliente rechaza la propuesta y crea otra con `propuesta_por` = cliente. Como máximo una visita `propuesta` o `aceptada` por trabajo.
- `estado_cambio_fecha` añade `caducado`: el cron caduca las propuestas cuya `fecha_nueva` ya ha pasado.
- Los cambios de fecha solo están permitidos en `aceptado` (en `en_curso` el trabajo ya ha empezado). Al aceptar un cambio se pone `recordatorio_enviado_at = null` y la cancelación tardía se calcula siempre contra la `fecha_programada` vigente.
- Proponer una visita o enviar un mensaje cuenta como primera respuesta del profesional (`primera_respuesta_at`).

### I19. Datos de `solicitudes.detalles`

El filtro tiene que recorrer el `jsonb`. **Cambio:** `detalles` es un objeto plano de como máximo 20 claves, con valores de tipo texto (≤ 500), número o booleano. Lo valida el trigger antes de filtrar.

### I20. Storage: archivos huérfanos y tipos

- El usuario puede subir directamente a su carpeta sin crear la fila (por ejemplo, en `chat` o `solicitudes`), y así saltarse los máximos de 5 y 50 fotos y llenar el 1 GB del plan gratuito. Los límites del bucket (tipo y tamaño) se mantienen y el cron borra los objetos sin fila que los referencie después de 24 h. El riesgo residual se documenta (sección 9).
- Bucket `trabajos`: admite `application/pdf` para las facturas. Rutas `{trabajo_id}/fotos/{uuid}.webp` y `{trabajo_id}/facturas/{uuid}.pdf`.
- Bucket nuevo `chat`, privado: `{conversacion_id}/{uuid}.webp`.
- "Enviar a otro profesional" **copia** los archivos a la nueva solicitud (`{cliente_id}/{solicitud_nueva}/…`) con la sesión del cliente, en lugar de reutilizar las rutas: la política de lectura depende del `solicitud_id` de la ruta. `reenviar_solicitud` también limpia `fecha_preferida` si ya ha pasado (el `CHECK` la rechazaría).

### I21. DAC7 y la fase 9

DAC7 exige el identificador de la cuenta donde se paga al profesional. Con Stripe Connect (fase 9) "los IBAN propios dejan de guardarse", pero la plataforma tiene que seguir comunicándolo. Dejo anotado para la fase 9 que hay que comprobar si la API de Stripe lo da completo; si no, se sigue guardando el IBAN cifrado. No cambia nada ahora.

### I22. Plazos de conservación que faltan

| Dato | Propuesta provisional | Quién valida |
|---|---|---|
| Mensajes del chat (texto) | 5 años desde el cierre del trabajo (plazo general de prescripción de acciones personales en España); después se borra el cuerpo y queda la tarjeta | abogado |
| `trabajo_fotos` | 12 meses desde el cierre (como las fotos del chat) | abogado |
| `reportes` (con `email_contacto` e `ip_hmac` de denuncias sin cuenta) | 24 meses; el email y la IP se borran al resolver | abogado |
| `huellas_registro` | 24 meses | abogado |
| `email_outbox.datos` | 30 días tras el envío (I2) | — |
| `pago_operaciones` | como `pago_movimientos` | gestor |

### I23. Consentimientos

`origen` admite `'aceptar_presupuesto'` (C6). Las versiones vigentes siguen en `configuracion`, y al cambiar una versión obligatoria `avisos_ok` pasa a falso en el siguiente refresco del JWT (como mucho 15 minutos).

---

## 4. Cambios menores

| Código | Cambio | Motivo |
|---|---|---|
| M1 | Índice propio en la segunda columna de las PK compuestas que son FK: `bloqueos (bloqueado_id)`, `tipo_profesional_certificados (tipo_certificado_id)`, `seccion_tipos (tipo_profesional_id)`, `profesional_insignias (tipo_certificado_id)` | La PK solo sirve de índice para la primera columna; el test "todas las FK tienen índice" fallaría |
| M2 | RLS de `profesional_servicios`, `zonas_cobertura`, `disponibilidad` y `galeria_fotos` para `anon`: solo de profesionales `activo` | Hoy dice "todos" y dejaría ver datos de profesionales dados de baja o suspendidos |
| M3 | `enviar_mensaje` tampoco permite escribir en trabajos `sin_respuesta` | Estado nuevo final |
| M4 | `plazo_resena_dias` (30): pasado ese plazo desde `pagado` ya no se puede valorar | Evita reseñas tardías usadas como presión; acota el estado `pagado` |
| M5 | `puntuacion_media` y `num_resenas` cuentan solo reseñas `visible`; el trigger salta también al cambiar `visible` | Una reseña oculta por fraude no debe contar |
| M6 | `num_cancelaciones`: cancelaciones del profesional desde `aceptado` más incidencias `no_presentado` resueltas `a_favor_cliente`; `trabajos.cerrado_por_papel` (`cliente`, `profesional`, `admin`, `sistema`) | Definición que faltaba; las métricas no dependen del perfil del que cancela |
| M7 | Al resolver una incidencia hacia `en_curso`, si ya hay una confirmación, `plazo_confirmacion_at` se vuelve a calcular desde la resolución; hacia `hecho`, se insertan las confirmaciones que falten con `origen = 'admin'` | La transición no decía qué pasa con el plazo |
| M8 | Recibo de reembolso: si se reembolsa algo después de emitir el recibo, el recibo no cambia (es inmutable) y el reembolso aparece en "Mis cobros", en el email y en `pago_movimientos`. No hay serie de recibos de reembolso en el MVP | Mantiene el recibo inmutable sin añadir otra serie |
| M9 | `mensajes` gana `visita_id` y `cambio_fecha_id` (FK **RESTRICT**), con `CHECK` de que van con su `tipo`; `tipo = 'imagen'` exige al menos un `mensaje_adjunto` (trigger diferido) | Las tarjetas nuevas necesitan su relación, como `presupuesto_id` |
| M10 | "Formación en altura" (Tejado y fachada) como certificado **no obligatorio** (solo insignia) en la semilla | No es una habilitación oficial; si lo prefieres obligatorio, se cambia en `tipo_profesional_certificados` sin desplegar |
| M11 | Los emails de seguridad (cambio de email o de contraseña, nuevo inicio de sesión con MFA) salen de triggers sobre `auth.users` y `auth.mfa_factors`, o de las notificaciones de seguridad propias de Supabase Auth si la versión las trae. Lo decido en la fase 2 tras comprobar la documentación actual | Hoy no se dice de dónde salen |
| M12 | Las funciones del admin que usan la secret key son solo las que llaman a la API de Auth (bloqueo y borrado), copian archivos al bucket `publico` o exportan DAC7. El resto de acciones de admin son RPC con la sesión del admin (`aal2`) | Aclara el alcance del uso "tareas de admin" |

---

## 5. Integración de A.12 en el modelo

Convenciones de A como siempre (`id uuid`, `created_at` y `updated_at`, índice en toda FK, "filtrado" y "protegida").

### 5.1 Tablas nuevas en `public`

**`public.seccion_tipos`** (I1). S: todos · I/U/D: admin.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| seccion_id | uuid | no | PK compuesta; FK `secciones` **CASCADE** |
| tipo_profesional_id | uuid | no | PK compuesta; FK `tipos_profesional` **CASCADE**; índice |
| orden | smallint | no | default 0 |

**`public.profesional_insignias`** (C3). S: todos (solo de profesionales `activo`) · I/U/D: solo el trigger de `certificados`.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| profesional_id | uuid | no | PK compuesta; FK `profesionales` **CASCADE** |
| tipo_certificado_id | uuid | no | PK compuesta; FK `tipos_certificado` **RESTRICT**; índice |
| verificado_at | timestamptz | no | |
| caduca_en | date | sí | |

**`public.visitas`**. S: participantes, admin · I/U: RPC (`proponer_visita`, `responder_visita`, `marcar_visita_realizada`, `cancelar_visita`).

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| trabajo_id | uuid | no | FK `trabajos` **RESTRICT**; índice único parcial `(trabajo_id) WHERE estado IN ('propuesta','aceptada')` |
| propuesta_por | uuid | no | FK `perfiles` **RESTRICT** |
| inicio / fin | timestamptz | no | `CHECK (fin > inicio AND fin - inicio <= interval '4 hours')`; `inicio > now()` en la RPC |
| estado | estado_visita | no | default `propuesta`; trigger de transiciones |
| notas | text | sí | ≤ 500, filtrado |
| respondida_at / realizada_at | timestamptz | sí | |

Solo con el trabajo en `solicitado`. Índice `(inicio) WHERE estado = 'aceptada'` para el cron.

**`public.cambios_fecha`**. S: participantes, admin · I/U: RPC.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| trabajo_id | uuid | no | FK **RESTRICT**; índice único parcial `(trabajo_id) WHERE estado = 'propuesto'` |
| propuesto_por | uuid | no | FK `perfiles` **RESTRICT** |
| fecha_anterior | timestamptz | no | foto fija para el historial |
| fecha_nueva | timestamptz | no | `> now()` en la RPC; índice `(fecha_nueva) WHERE estado = 'propuesto'` para la caducidad |
| motivo | text | sí | ≤ 300, filtrado |
| estado | estado_cambio_fecha | no | default `propuesto` |
| respondido_at | timestamptz | sí | |

**`public.mensaje_adjuntos`**. S: participantes, admin · I: RPC `enviar_mensaje` (con adjuntos) · D: purga.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| mensaje_id | uuid | no | FK `mensajes` **CASCADE** |
| conversacion_id | uuid | no | FK `conversaciones` **RESTRICT** (desnormalizado para contar 50 por conversación con un índice) |
| path | text | no | bucket `chat`, `{conversacion_id}/{uuid}.webp`; `CHECK` del prefijo |
| ancho / alto | integer | no | `CHECK (> 0)` |

Trigger: máximo `max_fotos_chat_mensaje` por mensaje y `max_fotos_chat_conversacion` por conversación.

**`public.trabajo_facturas`**. S: participantes, admin · I: profesional del trabajo, desde `hecho` · D: propio antes de que el cliente la descargue (si hay que corregirla).

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| trabajo_id | uuid | no | FK **RESTRICT**; máximo 5 por trabajo (trigger) |
| subida_por | uuid | no | FK `perfiles` **RESTRICT** |
| path | text | no | bucket `trabajos`, `{trabajo_id}/facturas/{uuid}.pdf` |
| descargada_at | timestamptz | sí | |

**`public.decisiones_moderacion`**. S: afectado, admin · I: RPC de admin · U: admin (`recurso_estado`), servidor (`notificada_at`).

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| usuario_afectado_id | uuid | no | FK `perfiles` **RESTRICT** |
| tipo | tipo_decision_moderacion | no | |
| tabla | text | sí | `CHECK` con la lista de tablas moderables |
| registro_id | uuid | sí | |
| motivo | text | no | ≤ 1000, texto claro para el afectado |
| base | text | no | `CHECK (base IN ('condiciones','ilegal'))` |
| decidido_por | uuid | sí | FK `perfiles` **SET NULL** |
| notificada_at | timestamptz | sí | |
| recurso_estado | estado_recurso | sí | |
| recurso_resuelto_at | timestamptz | sí | |

El texto del recurso vive en `consultas_soporte` (I14). Índice `(usuario_afectado_id, created_at DESC)`.

**`public.verificaciones_identidad`**. S: propio, admin · I: profesional propio (`pendiente`, máximo una pendiente) · U: RPC `admin_verificar_identidad`.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| profesional_id | uuid | no | FK **CASCADE**; índice único parcial `(profesional_id) WHERE estado = 'pendiente'` |
| archivo_path | text | sí | bucket `documentos-pro`; `CHECK ((estado = 'pendiente') = (archivo_path IS NOT NULL))`: al decidir, se pone a null y el servidor borra el archivo |
| estado | estado_verificacion | no | default `pendiente` |
| revisado_por | uuid | sí | FK `perfiles` **SET NULL** |
| revisado_at | timestamptz | sí | |
| motivo_rechazo | text | sí | ≤ 300 |

### 5.2 Tablas nuevas en `private`

**`private.lista_espera`** (I13). Solo RPC `apuntarse_lista_espera` (con firma, C5) y cron.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| email | text | no | ≤ 254, en minúsculas |
| barrio_id | uuid | sí | FK `barrios` **CASCADE** |
| municipio_texto | text | sí | ≤ 80 |
| tipo_profesional_id | uuid | sí | FK **CASCADE** |
| version_texto | text | no | versión de la primera capa aceptada |
| avisado_at | timestamptz | sí | al avisar se borra la fila (después de enviar) |
| expira_at | timestamptz | no | `created_at + retencion_lista_espera_meses` |

**`private.consultas_soporte`**. Solo RPC `crear_consulta` (con firma si no hay sesión) y admin.

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| usuario_id | uuid | sí | FK `perfiles` **SET NULL** |
| email | text | sí | obligatorio si no hay `usuario_id` (`CHECK`) |
| asunto | text | no | ≤ 120 |
| mensaje | text | no | ≤ 2000 |
| decision_id | uuid | sí | FK `decisiones_moderacion` **SET NULL** (recurso, I14) |
| estado | estado_consulta | no | default `abierta` |
| respuesta | text | sí | ≤ 4000 |
| respondida_por | uuid | sí | FK `perfiles` **SET NULL** |
| respondida_at | timestamptz | sí | |
| expira_at | timestamptz | no | `created_at + 24 meses` |

**`private.invitaciones`** y **`private.invitacion_usos`** (I16): `codigo text PK CHECK (codigo ~ '^[A-HJ-NP-Z2-9]{12,}$')`, `usos_max`, `usos`, `expira_at`, `nota`; y `(codigo FK CASCADE, usuario_id FK perfiles CASCADE, PK compuesta)`.

**`private.senales_fraude`**: `cliente_id` y `profesional_id` (FK `perfiles` **CASCADE**), `tipo` (`CHECK IN ('misma_ip','mismo_metodo_pago','misma_huella')`), `detalle jsonb` (sin IP en claro), `revisada_at`. Índice `(cliente_id, profesional_id)`.

**`private.huellas_registro`** (I15): `usuario_id` (FK `perfiles` **CASCADE**), `ip_hmac text`, `created_at`. Índice `(ip_hmac)`.

**`private.pago_operaciones`** (C2):

| Columna | Tipo | Nulo | Restricciones / notas |
|---|---|---|---|
| id | uuid | no | PK |
| pago_id | uuid | no | FK `pagos` **RESTRICT** |
| tipo | tipo_movimiento_pago | no | |
| importe_cent | bigint | no | `CHECK (> 0)` |
| idempotency_key | text | no | `UNIQUE`; se envía también al proveedor |
| estado | estado_operacion_pago | no | default `pendiente` |
| intentos | smallint | no | default 0, `CHECK (>= 0)` |
| proximo_intento_at | timestamptz | no | default `now()`; índice `WHERE estado = 'pendiente'` |
| reclamado_at | timestamptz | sí | recuperación de operaciones atascadas |
| ultimo_error | text | sí | ≤ 300, sin datos personales |
| no_antes_de | timestamptz | sí | para la liquidación con retención (D5) |

### 5.3 Columnas nuevas o modificadas

| Tabla | Cambio |
|---|---|
| `tipos_profesional` | se elimina `seccion_id` (I1) |
| `perfiles` | `suspendido_at` (protegida); **sin** `suspension_motivo` (C3) |
| `perfiles_privados` | `nombre` nullable hasta el onboarding (I7); `telefono` según D8 |
| `profesionales` | `pausado_hasta date`, `identidad_verificada_at`, `identidad_verificada boolean`, `num_solicitudes`, `num_sin_respuesta`, `num_cancelaciones` (protegidas, triggers), `stripe_account_id` (fase 9; la columna se crea en la fase 9, no ahora) |
| `trabajos` | `recordatorio_sin_respuesta_at`, `copiado_de_trabajo_id` (FK `trabajos` **SET NULL**), `cancelacion_tardia boolean not null default false`, `cerrado_por_papel` (M6) |
| `trabajo_direcciones` | `motivo` (I5) |
| `presupuestos` | `tipo tipo_presupuesto default 'principal'`, `presupuesto_principal_id` (FK `presupuestos` **RESTRICT**); índices únicos parciales de I17 |
| `pagos` | columnas de I4 |
| `pago_movimientos` | `presupuesto_id` (I4) |
| `incidencias` | `importe_final_cent bigint CHECK (>= 0)` (lo fija el admin al resolver) |
| `resenas` | `respuesta` (≤ 1000, filtrada), `respondida_at`, `respuesta_visible boolean default true`; `CHECK ((respuesta IS NULL) = (respondida_at IS NULL))`; una sola respuesta (trigger: `respuesta` solo pasa de null a valor) |
| `reportes` | `reportado_por` nullable; `email_contacto` (≤ 254) e `ip_hmac` para denuncias sin cuenta; `resena_id`, `galeria_foto_id`, `profesional_id`, `mensaje_adjunto_id` (FK **SET NULL**); `CHECK (num_nonnulls(conversacion_id, mensaje_id, resena_id, galeria_foto_id, profesional_id, mensaje_adjunto_id) >= 1)` |
| `mensajes` | `visita_id`, `cambio_fecha_id` (M9) |
| `consentimientos` | `trabajo_id` y los índices de C6; `origen` ampliado |
| `datos_fiscales` | `datos_dac7_cifrado bytea` (mismo esquema de cifrado que el NIF) |
| `email_outbox` | `destinatario_tipo`, `destinatario_ref`, `reclamado_at`; `CHECK` de `intentos` (I2) |

### 5.4 Enums (v2)

Cambios sobre A.3:

| Enum | Valores |
|---|---|
| `estado_trabajo` | + `sin_respuesta` |
| `tipo_mensaje` | + `imagen`, `tarjeta_visita`, `tarjeta_cambio_fecha` |
| `tipo_consentimiento` | + `inicio_antes_desistimiento` (**sin** `lista_espera`, ver C6) |
| `motivo_reporte` | + `resena_falsa`, `contenido_ilicito` |
| `tipo_presupuesto` (nuevo) | `principal`, `adicional` |
| `estado_visita` (nuevo) | `propuesta`, `aceptada`, `rechazada`, `realizada`, `cancelada` |
| `estado_cambio_fecha` (nuevo) | `propuesto`, `aceptado`, `rechazado`, `caducado` |
| `estado_consulta` (nuevo) | `abierta`, `respondida`, `cerrada` |
| `tipo_decision_moderacion` (nuevo) | `contenido_retirado`, `foto_rechazada`, `resena_oculta`, `respuesta_oculta`, `cuenta_suspendida`, `cuenta_reactivada` |
| `estado_recurso` (nuevo) | `pendiente`, `estimado`, `desestimado` |
| `estado_verificacion` (nuevo) | `pendiente`, `verificada`, `rechazada` |
| `tipo_destinatario` (nuevo) | `usuario`, `lista_espera`, `denuncia`, `consulta` |
| `estado_operacion_pago` (nuevo) | `pendiente`, `procesando`, `ok`, `error` |
| `origen_texto` | + `visita`, `cambio_fecha`, `respuesta_resena` |

### 5.5 Funciones (v2)

Todas con las reglas de A.1 (punto 1) y la convención de resultado de C1.

| Función | Ejecutable por | Notas |
|---|---|---|
| `proponer_visita`, `responder_visita(visita_id, accion, direccion_id?, inicio?, fin?)`, `marcar_visita_realizada`, `cancelar_visita` | participante según el caso | límite `visita` |
| `proponer_cambio_fecha`, `responder_cambio_fecha` | participante | límite `cambio_fecha` |
| `enviar_presupuesto_adicional`, `aceptar_presupuesto_adicional`, `rechazar_presupuesto_adicional` | profesional / cliente | I17 |
| `reenviar_solicitud(trabajo_id, profesional_id)` | cliente | solo desde `sin_respuesta`, `rechazado` o `cancelado` por inactividad |
| `responder_resena` | profesional del trabajo | una vez |
| `pausar_solicitudes(hasta)` | profesional | I12 |
| `denunciar(…, firma)`, `apuntarse_lista_espera(…, firma)`, `crear_consulta(…, firma?)` | anon, authenticated | C5 |
| `usar_invitacion(codigo)` | authenticated | I16 |
| `mi_cuenta()`, `mi_profesional()`, `mi_galeria()` | authenticated | C3 |
| `admin_suspender_usuario`, `admin_reactivar_usuario`, `admin_reembolsar(pago_id, importe)`, `admin_verificar_identidad`, `admin_moderar_respuesta_resena`, `admin_resolver_recurso`, `admin_metricas(desde, hasta)` | admin (`aal2`) | `admin_suspender_profesional` desaparece (I6) |
| `admin_exportar_dac7(anio, trimestre)` | servidor | descifra en el servidor, no en SQL |
| `private.reclamar_operaciones_pago(n)`, `private.registrar_operacion_pago(…)` | service_role | C2 |
| `private.pro_ve_direccion(trabajo_id)` | authenticated (desde la política) | I5 |
| `private.on_auth_user_deleted()` | trigger en `auth.users` | I7 |

### 5.6 Matriz de permisos: filas nuevas

| Tabla | anon | cliente | profesional | admin (aal2) | Escrituras |
|---|---|---|---|---|---|
| `seccion_tipos`, `profesional_insignias` | S | S | S | S (+ I/U/D `seccion_tipos`) | admin / trigger |
| `visitas`, `cambios_fecha` | — | S participante | S participante | S | RPC |
| `mensaje_adjuntos` | — | S participante | S participante | S | RPC |
| `trabajo_facturas` | — | S participante | S participante + I/D propio | S | — |
| `decisiones_moderacion` | — | S propio | S propio | S/I/U | RPC admin |
| `verificaciones_identidad` | — | — | S/I propio | S/U | RPC admin |

### 5.7 Storage y tiempo real

| Bucket | Público | Contenido | Escribe | Lee |
|---|---|---|---|---|
| `chat` (nuevo) | no | fotos del chat (JPEG, PNG, WebP; ≤ 5 MB) | participantes en `{conversacion_id}/…` | participantes, admin |
| `trabajos` | no | fotos del resultado y facturas (+ PDF) | profesional del trabajo | participantes, admin |
| `documentos-pro` | no | + documento de identidad | profesional en `{uid}/…` | propio, admin; URL firmada de 5 min |

Tiempo real: sin cambios. Los mensajes con imagen se emiten por el mismo trigger, con las rutas (no las URLs firmadas; el cliente las pide al abrirlas).

---

## 6. Máquinas de estado actualizadas

### Trabajo

Sobre A.5, cambian o se añaden estas filas:

| De | A | Quién | Cómo y efectos |
|---|---|---|---|
| `solicitado` | `sin_respuesta` | sistema | cron, cuando pasan `plazo_sin_respuesta_h` sin `primera_respuesta_at`; email al cliente con otros profesionales; `num_sin_respuesta + 1` |
| `solicitado`, `presupuestado` | `cancelado` | sistema | inactividad (I3, D9), baja o suspensión de la otra parte (I6, I7) |
| `en_curso` | `hecho` | sistema | segunda confirmación; **encola la captura** (C2); anula el adicional `enviado` (I17) |
| `hecho` | `pagado` | sistema (procesador de pagos) | `registrar_operacion_pago` con resultado correcto: recibo, emails, `num_trabajos + 1` |
| `solicitado` | `solicitado` | participantes | visitas: no cambian el estado del trabajo |

Estados finales: `valorado`, `rechazado`, `cancelado`, `sin_respuesta` (y `pagado` cuando vence `plazo_resena_dias`).

### Pago

`autorizado → capturado | anulado | fallido` · `capturado → liquidado | reembolsado` · `liquidado → reembolsado` (admin) · `fallido → capturado` (admin, reintento manual). Los reembolsos parciales y las autorizaciones de adicionales son movimientos y no cambian el estado (I4).

### Presupuesto

Principal: como en A.5. Adicional: `enviado → aceptado | rechazado | anulado | caducado` (sin `sustituido`).

### Visita, cambio de fecha y verificación de identidad

- Visita: `propuesta → aceptada | rechazada | cancelada`; `aceptada → realizada | cancelada`.
- Cambio de fecha: `propuesto → aceptado | rechazado | caducado`.
- Verificación de identidad: `pendiente → verificada | rechazada` (admin).

### Profesional

`alta_incompleta → activo` exige además identidad verificada (si D3) y, si `seguro_rc_obligatorio`, el seguro.

---

## 7. Configuración y plazos (A.9 v2)

Claves nuevas o cambiadas en `private.configuracion`:

| Clave | Valor inicial |
|---|---|
| `plazo_recordatorio_sin_respuesta_h` / `plazo_sin_respuesta_h` | 24 / 48 |
| `plazo_cancelacion_gratuita_h` | 24 |
| `plazo_inactividad_dias` | 30 (D9) |
| `plazo_resena_dias` | 30 (M4) |
| `dias_retencion_liquidacion` | 3 (D5) |
| `comision_pct` | 10 en staging; 0 en la beta de producción (D6) |
| `comision_iva_pct` / `comision_incluye_iva` | 21 / true (pendiente del gestor) |
| `seguro_rc_obligatorio` | false |
| `max_fotos_chat_mensaje` / `max_fotos_chat_conversacion` | 5 / 50 |
| `retencion_lista_espera_meses` | 12 |
| `beta_cerrada` | true hasta la fase 9 (I16) |
| `server_rpc_secret` | no pública; la pone el despliegue, nunca la semilla ni una migración (C5) |
| `limites` | + `denuncia [5,"1 day"]`, `lista_espera [5,"1 day"]`, `consulta [5,"1 day"]`, `visita [10,"1 day"]`, `cambio_fecha [10,"1 day"]` |

`config_publica()` no devuelve nunca `server_rpc_secret` (lista cerrada de claves, como ya estaba).

Cron: se **quita** "reactivar profesionales pausados" (I12) y se **añaden** caducar cambios de fecha, cancelar por inactividad, procesar `pago_operaciones` (capturas y liquidaciones vencidas), recuperar emails y operaciones atascados, borrar objetos de Storage huérfanos (I20) y vaciar `email_outbox.datos` a los 30 días.

Plazos de conservación: los de A.12 y los de I22.

---

## 8. Diagrama ER v2

Solo las relaciones; los atributos están en A.4 y en la sección 5.

```mermaid
erDiagram
  PERFILES ||--o| PERFILES_PRIVADOS : "datos privados"
  PERFILES ||--|| ROLES_USUARIO : "rol (private)"
  PERFILES ||--o{ HUELLAS_REGISTRO : "huella (private)"
  PERFILES ||--o{ DIRECCIONES : "guarda"
  PERFILES ||--o{ METODOS_PAGO : "registra"
  PERFILES ||--o{ CONSENTIMIENTOS : "acepta"
  PERFILES ||--o{ NOTIFICACIONES : "recibe"
  PERFILES ||--o{ BLOQUEOS : "bloquea"
  PERFILES ||--o| PROFESIONALES : "puede ser"
  PERFILES ||--o| DATOS_FISCALES : "fiscal (private)"
  PERFILES ||--o{ DECISIONES_MODERACION : "afectado"
  PERFILES ||--o{ CONSULTAS_SOPORTE : "pregunta (private)"
  PERFILES ||--o{ INVITACION_USOS : "usa (private)"
  INVITACIONES ||--o{ INVITACION_USOS : "usos"
  SECCIONES ||--o{ SECCION_TIPOS : "agrupa"
  TIPOS_PROFESIONAL ||--o{ SECCION_TIPOS : "aparece en"
  TIPOS_PROFESIONAL ||--o{ PALABRAS_CLAVE : "se busca por"
  TIPOS_PROFESIONAL ||--o{ TIPO_PROFESIONAL_CERTIFICADOS : "exige"
  TIPOS_CERTIFICADO ||--o{ TIPO_PROFESIONAL_CERTIFICADOS : "exigido en"
  TIPOS_CERTIFICADO ||--o{ CERTIFICADOS : "es de tipo"
  TIPOS_CERTIFICADO ||--o{ PROFESIONAL_INSIGNIAS : "insignia"
  BARRIOS ||--o{ PROFESIONALES : "base"
  BARRIOS ||--o{ ZONAS_COBERTURA : "cubierto"
  BARRIOS ||--o{ DIRECCIONES : "situa"
  BARRIOS ||--o{ LISTA_ESPERA : "espera (private)"
  TIPOS_PROFESIONAL ||--o{ LISTA_ESPERA : "espera"
  PROFESIONALES ||--o{ PROFESIONAL_SERVICIOS : "ofrece"
  TIPOS_PROFESIONAL ||--o{ PROFESIONAL_SERVICIOS : "ofrecido"
  PROFESIONALES ||--o{ ZONAS_COBERTURA : "cubre"
  PROFESIONALES ||--o{ DISPONIBILIDAD : "franjas"
  PROFESIONALES ||--o{ CERTIFICADOS : "sube"
  PROFESIONALES ||--o{ PROFESIONAL_INSIGNIAS : "muestra"
  PROFESIONALES ||--o{ GALERIA_FOTOS : "publica"
  PROFESIONALES ||--o{ VERIFICACIONES_IDENTIDAD : "identidad"
  PERFILES ||--o{ SOLICITUDES : "pide"
  PROFESIONALES ||--o{ SOLICITUDES : "recibe"
  TIPOS_PROFESIONAL ||--o{ SOLICITUDES : "de tipo"
  BARRIOS ||--o{ SOLICITUDES : "en"
  SOLICITUDES ||--o{ SOLICITUD_FOTOS : "adjunta"
  SOLICITUDES ||--o| TRABAJOS : "genera"
  TRABAJOS |o--o{ TRABAJOS : "copiado de"
  TRABAJOS ||--|| TICKETS : "codigo"
  TRABAJOS ||--|| CONVERSACIONES : "chat"
  TRABAJOS ||--o{ VISITAS : "visitas"
  TRABAJOS ||--o{ CAMBIOS_FECHA : "cambios de fecha"
  TRABAJOS ||--o{ CONSENTIMIENTOS : "desistimiento"
  CONVERSACIONES ||--|{ CONVERSACION_PARTICIPANTES : "participan"
  PERFILES ||--o{ CONVERSACION_PARTICIPANTES : "participa"
  CONVERSACIONES ||--o{ MENSAJES : "contiene"
  MENSAJES ||--o{ MENSAJE_ADJUNTOS : "fotos"
  VISITAS ||--o{ MENSAJES : "tarjeta"
  CAMBIOS_FECHA ||--o{ MENSAJES : "tarjeta"
  TRABAJOS ||--o{ PRESUPUESTOS : "versiones"
  PRESUPUESTOS |o--o{ PRESUPUESTOS : "adicionales"
  PRESUPUESTOS ||--|{ PRESUPUESTO_PARTIDAS : "partidas"
  TIPOS_IVA ||--o{ PRESUPUESTO_PARTIDAS : "aplica"
  TRABAJOS ||--o| TRABAJO_DIRECCIONES : "direccion compartida"
  TRABAJOS ||--o{ CONFIRMACIONES : "hecho"
  TRABAJOS ||--o{ TRABAJO_FOTOS : "resultado"
  TRABAJOS ||--o{ TRABAJO_FACTURAS : "factura del pro"
  TRABAJOS ||--o| PAGOS : "pago"
  METODOS_PAGO ||--o{ PAGOS : "usa"
  PAGOS ||--|{ PAGO_MOVIMIENTOS : "movimientos"
  PRESUPUESTOS ||--o{ PAGO_MOVIMIENTOS : "autoriza"
  PAGOS ||--o{ PAGO_OPERACIONES : "cola (private)"
  PAGOS ||--o| RECIBOS : "recibo"
  TRABAJOS ||--o| RESENAS : "valoracion"
  TRABAJOS ||--o{ INCIDENCIAS : "incidencias"
  PERFILES ||--o{ REPORTES : "reporta"
  CONVERSACIONES ||--o{ REPORTES : "sobre"
  RESENAS ||--o{ REPORTES : "sobre"
  GALERIA_FOTOS ||--o{ REPORTES : "sobre"
  PROFESIONALES ||--o{ REPORTES : "sobre"
  MENSAJE_ADJUNTOS ||--o{ REPORTES : "sobre"
  DECISIONES_MODERACION ||--o{ CONSULTAS_SOPORTE : "recurso"
  PERFILES ||--o{ SENALES_FRAUDE : "par cliente-pro (private)"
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

En `private`: `ROLES_USUARIO`, `DATOS_FISCALES`, `HUELLAS_REGISTRO`, `LISTA_ESPERA`, `CONSULTAS_SOPORTE`, `INVITACIONES`, `INVITACION_USOS`, `SENALES_FRAUDE`, `PAGO_OPERACIONES`, `EMAIL_OUTBOX`, `EMAIL_EVENTOS`, `EMAILS_CAPTURADOS`, `FILTRO_DETECCIONES`, `MODERACION_ORIGINALES`, `AUDIT_LOG`, `RATE_LIMITS`, `CONTADORES_NUMERACION` y `CONFIGURACION`. El resto, en `public`.

---

## 9. Riesgos residuales (se documentan, no se resuelven en el MVP)

- **Subida directa a Storage:** un usuario puede subir a su propia carpeta sin pasar por el servidor y saltarse el borrado de EXIF de **su** foto y los límites de número de fotos (hasta que el cron borra los huérfanos). Los límites de tipo y tamaño del bucket se mantienen.
- **`autocompletar` sin firma:** se puede llamar por la Data API sin el límite por IP. Es solo lectura con índice GIN; el coste es CPU de la base de datos. Si se abusa, se le añade firma como en C5.
- **`SERVER_RPC_SECRET` dentro de la base de datos** (C5): aparece en los `pg_dump` (cifrados). Si se filtra, permite saltarse Turnstile y los límites de las RPC anónimas, no leer datos. Se rota cambiando la variable y la fila de configuración.
- **Claims del JWT con hasta 15 minutos de retraso** tras una suspensión o un cambio de versión de los textos legales; las funciones lo vuelven a comprobar en la base de datos y la suspensión bloquea además la sesión en Auth.
- **Fotos del chat sin moderación previa** (ya estaba en A.11).
- **Triggers sobre `auth.users`:** dependen de que Supabase siga permitiéndolos (A.11). Se prueban en la 1b; si una versión futura lo impide, la alternativa es el Auth Hook "before user created".

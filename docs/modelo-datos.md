# Modelo de datos v2 (aprobado en la fase 0)

**Este documento es la referencia vinculante de las migraciones** y sustituye al Anexo A de `docs/SPEC.md` (v1). Es el Anexo A con los cambios de la v5 (A.12) y de la revisión de la fase 0 ya integrados. El motivo de cada cambio está en `docs/fase-0-revision-modelo.md`; los códigos entre corchetes (por ejemplo, [C3]) remiten a ese documento. Cualquier cambio posterior se hace con una propuesta y una migración nueva, nunca editando una migración aplicada.

Decisiones aprobadas en la fase 0: D1 (cinco usos de la secret key, con el procesador de pagos), D2 (firma HMAC del servidor en las RPC anónimas que escriben), D3 (identidad verificada para pasar a `activo`), D4 (el listado excluye a quien no cubre el barrio del cliente), D5 (3 días de retención antes de liquidar), D6 (comisión del 10 % en staging y 0 % en la beta de producción), D7 (el bloqueo no corta el chat de un trabajo con dinero en marcha), D8 (sin teléfono del cliente en el MVP) y D9 (cancelación por inactividad a los 30 días).

**Convenciones comunes (no se repiten en cada tabla):**

- Nombres en español y `snake_case`, sin tildes ni eñes en identificadores (`resenas`, `anio`).
- Todas las tablas tienen `created_at timestamptz not null default now()` y `updated_at timestamptz not null default now()`, con el trigger `private.set_updated_at()`. Todo en UTC.
- Claves primarias `id uuid default gen_random_uuid()`, salvo las indicadas (claves naturales de catálogo o configuración y tablas internas de `private` que nunca salen por la API).
- **Todas las claves foráneas tienen índice** (aunque no se liste abajo).
- **Las PK compuestas cuya segunda columna es una FK llevan un índice propio en esa columna** (la PK solo sirve de índice para la primera) [M1].
- "Filtrado" en una columna significa que el trigger `private.filtrar_contacto()` la procesa antes de guardar (A.1, punto 8).
- Las longitudes máximas (`≤ n`) se aplican al **texto original** dentro del trigger del filtro, antes de cualquier expresión regular, porque los triggers `BEFORE` se ejecutan antes que los `CHECK`. En las columnas filtradas, el `CHECK (char_length(col) <= 2n)` queda como tope de seguridad, ya que "•••• oculto" puede alargar el texto. En las no filtradas, `CHECK (char_length(col) <= n)`. Siempre además de Zod [C7].
- "Protegida" significa que `authenticated` no tiene `UPDATE` sobre esa columna (`REVOKE UPDATE` sobre la tabla + `GRANT UPDATE (columnas permitidas)`), y un trigger lo comprueba otra vez.
- **Los permisos por columna valen para un rol en todas las filas que deja ver RLS, no por fila.** Cuando el propietario necesita más columnas que los demás usuarios con sesión, la parte pública sale de una tabla de proyección o de una RPC `mi_*()` [C3]. En el código nunca se usa `select('*')`: siempre la lista de columnas.
- **Privilegios por defecto** [C4]: la primera migración revoca los privilegios por defecto (`ALTER DEFAULT PRIVILEGES … REVOKE ALL ON TABLES` y `REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated`) en `public` y `private`. Cada tabla y función concede después exactamente lo que dice A.7. Un test de la fase 1b compara los privilegios reales con una lista esperada commiteada.
- Esquemas: `public` (expuesto por la Data API), `private` (no expuesto; sin permisos sobre tablas para `anon` ni `authenticated`, y **con RLS activada sin políticas** como barrera adicional), y los de Supabase (`auth`, `storage`, `realtime`). `anon` y `authenticated` tienen `USAGE` sobre `private` y `EXECUTE` solo sobre las funciones auxiliares que usan las políticas (`private.es_admin()`, `private.mi_profesional_id()`, `private.es_participante()`, `private.pro_ve_direccion()`, `private.termino_respuesta()`). Extensiones en `extensions`: `unaccent`, `pg_trgm`, `pgcrypto` y, solo en local y CI, `pgtap`.
- **Resultado de las RPC** [C1]: todas las funciones de negocio devuelven `jsonb` con `{"ok": true, …}` o `{"ok": false, "codigo": "…"}` (`TRANSICION_NO_PERMITIDA`, `RATE_LIMIT`, `NO_AUTORIZADO`, `VALOR_DEMASIADO_LARGO`, `NO_ENCONTRADO`, `CONFLICTO`…). La Server Action convierte el código en un mensaje amable (y `RATE_LIMIT` en un 429).
- **Fechas de calendario** (año del ticket y del recibo, "hoy", plazos en días) se calculan en `Europe/Madrid`: `(now() AT TIME ZONE 'Europe/Madrid')` [I8].

### A.1 Decisiones de diseño

1. **Escrituras de negocio solo mediante funciones.** Las tablas con estados, importes o textos que afectan a otra persona (`solicitudes`, `trabajos`, `tickets`, `presupuestos`, `presupuesto_partidas`, `confirmaciones`, `pagos`, `pago_movimientos`, `recibos`, `resenas`, `conversaciones`, `mensajes`, `incidencias`, `reportes`, `notificaciones`) **no conceden `INSERT`, `UPDATE` ni `DELETE` a `authenticated`**. Se modifican con funciones `public.*` `SECURITY DEFINER` (con `SET search_path = ''`, nombres cualificados y un comentario que explica por qué son `DEFINER`). Cada función, en una sola transacción: comprueba `auth.uid()`, rol, consentimientos vigentes, bloqueos y límite de peticiones; bloquea la fila con `SELECT … FOR UPDATE`; valida la transición; escribe; encola los emails y las operaciones de pago; crea las notificaciones, y registra en `audit_log`. Las Server Actions validan con Zod y llaman a estas funciones **con la sesión del usuario** (nunca con la `service_role`). `EXECUTE` revocado a `public` y `anon` en todas, y concedido solo a quien corresponde (A.6).
   - **Rechazos registrados sin transacciones autónomas** [C1]. Postgres no tiene transacciones autónomas, así que la parte que escribe va dentro de un bloque `BEGIN … EXCEPTION` (una subtransacción). Si la transición no es válida, se deshace solo la subtransacción, la función inserta en `audit_log` (`accion = 'transicion_rechazada'`) y **devuelve** `{"ok": false, "codigo": "TRANSICION_NO_PERMITIDA"}` sin relanzar, de modo que la transacción exterior hace commit solo con la fila de auditoría.
   - Los triggers `BEFORE UPDATE` de las máquinas de estado son la segunda barrera por si una función tiene un fallo, y **sí lanzan** excepción. Como `authenticated` no tiene `UPDATE` sobre esas tablas, solo se alcanzan desde una función con un error; ese caso no queda en `audit_log`, pero sí en Sentry a través de la Server Action.
2. **Perfil sin clave foránea hacia `auth.users`, a propósito.** `perfiles.id` es el mismo UUID que `auth.users.id`, pero sin FK: al eliminar una cuenta se borra el usuario de Auth (el email queda libre) y el perfil se conserva **anonimizado** para mantener trabajos, pagos, recibos y reseñas ("Usuario eliminado"). La coherencia la garantizan el trigger de alta `private.handle_new_user()` (en `auth.users`, `AFTER INSERT`) y el proceso de baja (A.10).
3. **El profesional tiene un id público propio.** `profesionales.id` es el que aparece en URLs y en todas las relaciones del catálogo; `profesionales.usuario_id` (el id de Auth) **nunca se concede a `anon`** por permisos de columna. Las políticas de las filas del profesional usan `(select private.mi_profesional_id())`, una función `STABLE SECURITY DEFINER` que se evalúa una vez por consulta.
4. **Nombres públicos desnormalizados.** `profesionales.nombre_publico` (nombre comercial, o nombre de pila + inicial del apellido) y `resenas.autor_nombre_publico` los rellena un trigger. Así, las vistas y consultas públicas no tocan `perfiles`, `perfiles_privados` ni `auth.users`. En la baja se sobrescriben con "Usuario eliminado".
5. **Rol y estado de la cuenta en el JWT.** El rol vive en `private.roles_usuario` (sin permisos de escritura para nadie salvo funciones y SQL). El Custom Access Token Hook `private.custom_access_token_hook(event jsonb)` añade los claims `user_role`, `onboarding_ok` (rol y nombre elegidos), `avisos_ok` (consentimientos obligatorios vigentes aceptados), `invitacion_ok` (invitación usada, o `configuracion.beta_cerrada = false`) y `cuenta_bloqueada` (`suspendido_at` o `baja_at` no nulos), para que `proxy.ts` no consulte la base de datos en cada petición; tras aceptar los avisos o usar la invitación se refresca la sesión. Las funciones vuelven a comprobarlo en la base de datos. Un rol por usuario en el MVP. El rol admin solo se asigna por SQL o por la semilla. `private.es_admin()` devuelve verdadero solo si `user_role = 'admin'` **y** `aal = 'aal2'`.
6. **Borrador de solicitud sin cuenta.** El formulario se guarda en el navegador hasta el último paso. Con email y contraseña, la Server Action valida y filtra el borrador y lo envía en `options.data.borrador_solicitud` de `signUp` (máximo 4 KB); `private.handle_new_user()` (trigger **`BEFORE INSERT`** en `auth.users`, porque un `AFTER INSERT` no puede modificar la fila insertada) lo valida de nuevo, crea la fila de `solicitudes` con estado `pendiente_email` y quita esa clave de `NEW.raw_user_meta_data`. **Si el borrador no es válido, se descarta sin lanzar error**: un error en ese trigger bloquearía el registro con un mensaje genérico [I7]. El usuario puede cambiar `user_metadata` más tarde con `updateUser`, así que el rol, el nombre y el borrador se leen **solo** en el alta. Cuando el usuario confirma el email y acepta los avisos, la Server Action de `/bienvenida/avisos` llama a `enviar_solicitud`. Con Google ya hay sesión y se llama directamente a `crear_solicitud` + `enviar_solicitud`. Las fotos se suben cuando ya hay sesión; si el usuario confirma en otro dispositivo, la solicitud sale sin fotos y puede añadirlas desde el chat. El rol que llega en los metadatos solo puede ser `cliente` o `profesional`; cualquier otro valor se ignora.
7. **Solicitud y trabajo separados.** `solicitudes` guarda lo que pide el cliente; `trabajos` nace al enviarla (relación 1:1) y lleva la máquina de estados, el ticket, la conversación, el presupuesto aceptado y el pago.
8. **Filtro de contacto también en Postgres.** `private.filtrar_contacto()` (trigger `BEFORE INSERT OR UPDATE`) aplica a las columnas marcadas como "filtrado" las mismas reglas que `lib/contact-filter.ts`: expresiones regulares POSIX sin cuantificadores anidados. **Antes** de aplicarlas comprueba la longitud del texto original (los límites le llegan como argumentos del trigger) y lanza `VALOR_DEMASIADO_LARGO` si se supera [C7]. En `jsonb` (`solicitudes.detalles`) recorre los valores de texto de un objeto plano. Sustituye lo detectado por "•••• oculto", guarda el original en `private.moderacion_originales` y la detección en `private.filtro_detecciones`. Ambas implementaciones comparten `tests/fixtures/contact-filter.json`, que se ejecuta con Vitest y con pgTAP. Motivo: un `INSERT` directo por la API REST no pasa por la Server Action.
9. **Dinero.** Céntimos en `bigint`. Importes de cada partida en columnas generadas; redondeo por línea con `round(numeric)` (al alza desde la mitad, en valor absoluto); el total del presupuesto es la suma de las partidas. Comisión = `round(total × pct / 100)`; neto = total − comisión; `CHECK (comision_cent + neto_profesional_cent = importe_total_cent)`. El pago y el recibo guardan una foto fija de la comisión y del IVA.
10. **Numeración.** Ticket: secuencia `private.ticket_seq`, con el formato `TK-AAAA-NNNNNN` (el año es el de creación en `Europe/Madrid`; el número no se reinicia, lo que el prompt permite). El año del recibo también es el de `Europe/Madrid` [I8]. Recibo: `private.contadores_numeracion` (`UPDATE … SET ultimo = ultimo + 1 … RETURNING` dentro de la transacción de la captura). Si la transacción falla, el contador vuelve atrás y no quedan huecos.
11. **Tiempo real sin escuchar tablas.** Ninguna tabla se añade a la publicación `supabase_realtime`. Los triggers `AFTER INSERT` de `mensajes` y `notificaciones` llaman a `realtime.send(…, private => true)` en los canales `conversacion:{id}` y `usuario:{uid}`, con la fila ya filtrada. "Escribiendo…" es un broadcast del cliente que no se guarda. Políticas en `realtime.messages` en A.8.
12. **Límite de peticiones en Postgres (no Upstash).** Motivos: no añade proveedor ni cuenta; se comprueba **dentro de las mismas funciones** que escriben, así que no se puede esquivar llamando a la API directamente, y es transaccional. Coste: una escritura más por acción y una purga diaria. Ventana fija en `private.rate_limits`. Claves: `u:{uid}:{accion}` para usuarios con sesión; `ip:{hmac}:{accion}` para anónimos, donde el HMAC de la IP lo calcula el servidor con `RATE_LIMIT_SECRET` (nunca se guarda la IP en claro). Los límites por acción están en `configuracion` (A.9). Supabase Auth mantiene además sus propios límites.

- **Firma del servidor en las RPC anónimas** [C5, D2]. `rate_limit_ip`, `denunciar`, `apuntarse_lista_espera` y `crear_consulta` (sin sesión) se pueden llamar con la publishable key directamente por la Data API. Por eso reciben un parámetro `firma` = HMAC-SHA256 (`SERVER_RPC_SECRET`) de `accion | ip_hmac | ventana de 5 minutos | sha256 del contenido`, que el servidor calcula **después** de validar Turnstile. `private.verificar_firma_servidor()` la comprueba con `extensions.hmac()` contra `configuracion.server_rpc_secret` (aceptando la ventana actual y la anterior). Sin firma válida, la función devuelve `NO_AUTORIZADO` sin escribir nada.

13. **NIF e IBAN cifrados en la aplicación (no en Vault).** AES-256-GCM con `DATA_ENCRYPTION_KEY` (32 bytes, solo servidor). Formato `bytea` = versión de clave (1 byte) ‖ IV (12) ‖ texto cifrado ‖ etiqueta (16). La columna `clave_version` permite rotar la clave. Se elige frente a Supabase Vault porque así **la clave nunca está en la base de datos ni en sus copias** (`pg_dump`): con Vault, cualquiera con acceso SQL como `postgres` o con una copia y la clave raíz podría descifrar. Coste asumido: no se puede buscar por NIF (no hace falta). Se guardan en claro solo los últimos dígitos para mostrarlos enmascarados.
14. **Emails fiables sin datos de más.** Las funciones encolan con `private.encolar_email()`, que guarda el tipo y el id del destinatario (un usuario, una fila de la lista de espera, una denuncia o una consulta de soporte), **no su email** [I2]. El despachador (`lib/server/email/dispatcher.ts`, `server-only`) se ejecuta con `after()` y con el cron, toma filas con `FOR UPDATE SKIP LOCKED`, recupera las que llevan más de 10 minutos en `enviando`, resuelve el email del destinatario en ese momento (en Auth o en la fila de origen) y guarda en `enviado_a` a qué dirección se envió. Envía la cabecera `Idempotency-Key` de Resend con la clave de idempotencia del outbox, para no duplicar el envío si falla el `UPDATE` posterior. Por eso necesita la `service_role` (uso permitido, sección 12.2). No recibe ningún dato del usuario que hizo la acción. A los 30 días de enviado, `datos` se vacía.
15. **Datos que caducan.** Plazos en `configuracion` y aplicados por `private.purgar_caducados()`, que llama el cron (A.9).
16. **Pagos mediante una cola** [C2, D1]. `PaymentProvider` es código TypeScript (y, con Stripe, una llamada HTTP), así que una función SQL no puede llamarlo. Las transacciones de negocio **encolan** en `private.pago_operaciones` la captura, el reembolso, la anulación o la liquidación, con su clave de idempotencia. El **procesador de pagos** (`lib/server/pagos/procesador.ts`, `server-only`, ejecutado con `after()` y con el cron) toma las operaciones con `FOR UPDATE SKIP LOCKED`, llama al proveedor con esa misma clave de idempotencia y registra el resultado con `private.registrar_operacion_pago()`, que en una transacción actualiza el pago, asigna el número de recibo, crea el recibo, avanza el trabajo, encola los emails y escribe `pago_movimientos` y `audit_log`. Es el **quinto uso permitido de la secret key** (junto con el webhook de Stripe de la fase 9). La autorización al aceptar un presupuesto sigue siendo síncrona en SQL con el proveedor `simulado`; la fase 9 la rediseña con Stripe.
17. **Usos de la secret key** (sección 12.2): cron, webhook de Resend, tareas de admin (solo las que llaman a la API de admin de Auth, copian archivos al bucket `publico` o exportan DAC7; el resto de acciones de admin son RPC con la sesión `aal2` del admin) [M12], despachador de la `email_outbox` y procesador de pagos (más el webhook de Stripe en la fase 9).

### A.2 Diagrama entidad-relación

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

### A.3 Tipos enumerados (`public`)

| Enum                         | Valores                                                                                                                                                                                                                 |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rol_usuario`              | `cliente`, `profesional`, `admin`                                                                                                                                                                                 |
| `estado_profesional`       | `alta_incompleta`, `activo`, `suspendido`, `baja`                                                                                                                                                               |
| `estado_certificado`       | `pendiente`, `verificado`, `rechazado`, `caducado`                                                                                                                                                              |
| `estado_moderacion`        | `pendiente`, `aprobada`, `rechazada`                                                                                                                                                                              |
| `tipo_foto_galeria`        | `galeria`, `perfil`                                                                                                                                                                                                 |
| `estado_solicitud`         | `pendiente_email`, `enviada`                                                                                                                                                                                        |
| `urgencia_solicitud`       | `hoy`, `esta_semana`, `sin_prisa`                                                                                                                                                                                 |
| `estado_trabajo`           | `solicitado`, `presupuestado`, `aceptado`, `en_curso`, `en_incidencia`, `hecho`, `pagado`, `valorado`, `rechazado`, `cancelado`, `sin_respuesta`                                                  |
| `estado_presupuesto`       | `enviado`, `aceptado`, `rechazado`, `sustituido`, `caducado`, `anulado`                                                                                                                                     |
| `tipo_partida`             | `mano_obra`, `materiales`, `desplazamiento`, `otro`                                                                                                                                                             |
| `parte_trabajo`            | `cliente`, `profesional`                                                                                                                                                                                            |
| `origen_confirmacion`      | `usuario`, `automatica`, `admin`                                                                                                                                                                                  |
| `estado_pago`              | `autorizado`, `capturado`, `liquidado`, `anulado`, `reembolsado`, `fallido`                                                                                                                                 |
| `tipo_movimiento_pago`     | `autorizacion`, `captura`, `liquidacion`, `anulacion`, `reembolso`                                                                                                                                            |
| `tipo_mensaje`             | `texto`, `tarjeta_solicitud`, `tarjeta_presupuesto`, `tarjeta_estado`, `sistema`, `imagen`, `tarjeta_visita`, `tarjeta_cambio_fecha`                                                                    |
| `tipo_consentimiento`      | `condiciones_uso`, `avisos_servicio`, `comunicaciones_comerciales`, `condiciones_profesional`, `inicio_antes_desistimiento` (por trabajo; la lista de espera guarda su consentimiento en su propia fila [C6]) |
| `estado_email_usuario`     | `ok`, `rebotado`, `spam`                                                                                                                                                                                          |
| `estado_email`             | `pendiente`, `enviando`, `enviado`, `fallido`, `descartado`                                                                                                                                                   |
| `categoria_email`          | `autenticacion`, `servicio`, `comercial`                                                                                                                                                                          |
| `tipo_evento_email`        | `entregado`, `retrasado`, `rebotado`, `spam`                                                                                                                                                                    |
| `motivo_incidencia`        | `calidad`, `no_presentado`, `danos`, `importe`, `otro`                                                                                                                                                        |
| `estado_incidencia`        | `abierta`, `en_revision`, `resuelta`                                                                                                                                                                              |
| `resolucion_incidencia`    | `a_favor_cliente`, `a_favor_profesional`, `acuerdo`                                                                                                                                                               |
| `motivo_reporte`           | `contacto_externo`, `trato_inadecuado`, `fraude`, `contenido_inapropiado`, `resena_falsa`, `contenido_ilicito`, `otro`                                                                                    |
| `estado_reporte`           | `abierto`, `resuelto`, `descartado`                                                                                                                                                                               |
| `origen_texto`             | `mensaje`, `solicitud`, `presupuesto`, `perfil`, `resena`, `incidencia`, `galeria`, `direccion`, `reporte`, `visita`, `cambio_fecha`, `respuesta_resena`                                        |
| `tipo_fiscal`              | `autonomo`, `sociedad`                                                                                                                                                                                              |
| `tipo_presupuesto`         | `principal`, `adicional`                                                                                                                                                                                            |
| `estado_visita`            | `propuesta`, `aceptada`, `rechazada`, `realizada`, `cancelada`                                                                                                                                                |
| `estado_cambio_fecha`      | `propuesto`, `aceptado`, `rechazado`, `caducado`                                                                                                                                                                |
| `estado_consulta`          | `abierta`, `respondida`, `cerrada`                                                                                                                                                                                |
| `tipo_decision_moderacion` | `contenido_retirado`, `foto_rechazada`, `resena_oculta`, `respuesta_oculta`, `cuenta_suspendida`, `cuenta_reactivada`                                                                                       |
| `estado_recurso`           | `pendiente`, `estimado`, `desestimado`                                                                                                                                                                            |
| `estado_verificacion`      | `pendiente`, `verificada`, `rechazada`                                                                                                                                                                            |
| `tipo_destinatario`        | `usuario`, `lista_espera`, `denuncia`, `consulta`                                                                                                                                                               |
| `estado_operacion_pago`    | `pendiente`, `procesando`, `ok`, `error`                                                                                                                                                                        |
| `papel_actor`              | `cliente`, `profesional`, `admin`, `sistema`                                                                                                                                                                    |

### A.4 Diccionario de datos

Leyenda de permisos: **S** leer, **I** insertar, **U** actualizar, **D** borrar. "Participante" = cliente o profesional del trabajo. "Admin" = `private.es_admin()` (rol admin con `aal2`). "Servidor" = `service_role` en uno de sus usos permitidos (A.1, punto 17). "RPC" = solo mediante las funciones de A.6.

#### Catálogo

**`public.secciones`**: las 12 secciones de servicios. S: todos (`anon` solo las activas) · I/U/D: admin.

| Columna     | Tipo     | Nulo | Restricciones / notas                              |
| ----------- | -------- | ---- | -------------------------------------------------- |
| id          | uuid     | no   | PK                                                 |
| slug        | text     | no   | `UNIQUE`, `CHECK (slug ~ '^[a-z0-9-]{2,60}$')` |
| nombre      | text     | no   | ≤ 60                                              |
| descripcion | text     | sí  | ≤ 300                                             |
| icono       | text     | no   | nombre del icono de `lucide-react`               |
| orden       | smallint | no   | default 0                                          |
| activa      | boolean  | no   | default true                                       |

**`public.tipos_profesional`**: fontanero, frigorista, etc. Un tipo puede estar en varias secciones (albañil está en Cocina y baño, Paredes y suelos y Tejado y fachada), así que la relación va en `seccion_tipos` [I1]. S: todos · I/U/D: admin.

| Columna                | Tipo     | Nulo | Restricciones / notas                                                                  |
| ---------------------- | -------- | ---- | -------------------------------------------------------------------------------------- |
| id                     | uuid     | no   | PK                                                                                     |
| slug                   | text     | no   | `UNIQUE`, `CHECK (slug ~ '^[a-z0-9-]{2,60}$')` (se usa en `/ciudad-real/[tipo]`) |
| nombre / nombre_plural | text     | no   | ≤ 60                                                                                  |
| requiere_habilitacion  | boolean  | no   | default false                                                                          |
| nota_habilitacion      | text     | sí  | ≤ 120 ("Sí, para gas")                                                               |
| intro_seo              | text     | sí  | ≤ 1500, texto de la página de aterrizaje                                             |
| orden                  | smallint | no   | default 0                                                                              |
| activo                 | boolean  | no   | default true                                                                           |

Cambiar `requiere_habilitacion` recalcula `profesional_servicios.habilitado` de ese tipo [I11].

**`public.seccion_tipos`**: qué tipos agrupa cada sección. S: todos · I/U/D: admin.

| Columna             | Tipo     | Nulo | Restricciones / notas                                                    |
| ------------------- | -------- | ---- | ------------------------------------------------------------------------ |
| seccion_id          | uuid     | no   | PK compuesta; FK `secciones` **CASCADE**                         |
| tipo_profesional_id | uuid     | no   | PK compuesta; FK `tipos_profesional` **CASCADE**; índice propio |
| orden               | smallint | no   | default 0                                                                |

**`public.palabras_clave`**: términos del autocompletado. S: todos · I/U/D: admin.

| Columna             | Tipo | Nulo | Restricciones / notas                                                                                                                     |
| ------------------- | ---- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| id                  | uuid | no   | PK                                                                                                                                        |
| tipo_profesional_id | uuid | no   | FK **CASCADE**                                                                                                                      |
| termino             | text | no   | ≤ 60                                                                                                                                     |
| termino_norm        | text | no   | `GENERATED ALWAYS AS (public.normalizar(termino)) STORED`; `UNIQUE (tipo_profesional_id, termino_norm)`; índice GIN `gin_trgm_ops` |

`public.normalizar(text)`: `IMMUTABLE`, `PARALLEL SAFE`, `SET search_path = ''`; devuelve `lower(extensions.unaccent('extensions.unaccent'::regdictionary, $1))`. Envoltorio inmutable necesario para indexar.

**`public.tipos_certificado`**: carné de instalador de gas, RITE, gases fluorados, seguro de RC, etc. S: todos · I/U/D: admin.

| Columna     | Tipo    | Nulo | Restricciones / notas                                                |
| ----------- | ------- | ---- | -------------------------------------------------------------------- |
| id          | uuid    | no   | PK                                                                   |
| codigo      | text    | no   | `UNIQUE`, `CHECK (codigo ~ '^[a-z0-9_]+$')`                      |
| nombre      | text    | no   | ≤ 100 (es el texto de la insignia "Habilitación verificada · …") |
| descripcion | text    | sí  | ≤ 500                                                               |
| caduca      | boolean | no   | si exige `caduca_en`                                               |
| es_seguro   | boolean | no   | default false (seguro de responsabilidad civil)                      |

**`public.tipo_profesional_certificados`**: qué certificados exige cada tipo. S: todos · I/U/D: admin.

| Columna             | Tipo    | Nulo | Restricciones / notas                                                         |
| ------------------- | ------- | ---- | ----------------------------------------------------------------------------- |
| tipo_profesional_id | uuid    | no   | PK compuesta; FK **CASCADE**                                            |
| tipo_certificado_id | uuid    | no   | PK compuesta; FK **RESTRICT**; índice propio                           |
| obligatorio         | boolean | no   | true: sin él, el profesional no aparece en ese tipo; false: solo da insignia |

Cualquier cambio en esta tabla recalcula `profesional_servicios.habilitado` de los profesionales de ese tipo [I11]. La "formación en altura" de Tejado y fachada se carga como no obligatoria (solo insignia) [M10].

**`public.barrios`**: barrios de Ciudad Real con coordenadas aproximadas. S: todos · I/U/D: admin.

| Columna   | Tipo         | Nulo | Restricciones / notas                |
| --------- | ------------ | ---- | ------------------------------------ |
| id        | uuid         | no   | PK                                   |
| slug      | text         | no   | `UNIQUE`                           |
| nombre    | text         | no   | ≤ 80                                |
| municipio | text         | no   | default 'Ciudad Real'                |
| lat       | numeric(9,6) | no   | `CHECK (lat BETWEEN -90 AND 90)`   |
| lng       | numeric(9,6) | no   | `CHECK (lng BETWEEN -180 AND 180)` |
| activo    | boolean      | no   | default true                         |

**`public.tipos_iva`**: S: `authenticated` · I/U/D: admin.

| Columna         | Tipo         | Nulo | Restricciones / notas                                  |
| --------------- | ------------ | ---- | ------------------------------------------------------ |
| codigo          | text         | no   | PK (`general_21`, `reducido_10_vivienda`)          |
| nombre          | text         | no   | ≤ 80                                                  |
| porcentaje      | numeric(5,2) | no   | `CHECK (porcentaje BETWEEN 0 AND 100)`               |
| descripcion_uso | text         | sí  | ≤ 500 (cuándo se puede aplicar; lo valida el gestor) |
| activo          | boolean      | no   | default true                                           |

#### Usuarios y cuenta

**`public.perfiles`**: un registro por usuario. S (filas): propio; contraparte de una conversación común; admin · S (columnas para `authenticated`): solo `id`, `nombre_mostrar` y `avatar_path` [C3]; el resto de la propia cuenta se lee con la RPC `mi_cuenta()` (y lo que necesita `proxy.ts` va en el JWT) · U: propio, solo `avatar_path` · I/D: nadie (trigger de alta y proceso de baja).

| Columna               | Tipo                 | Nulo | Restricciones / notas                                                                                                                  |
| --------------------- | -------------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------- |
| id                    | uuid                 | no   | PK = `auth.users.id`, **sin FK** (A.1, punto 2)                                                                                |
| nombre_mostrar        | text                 | no   | ≤ 60, nombre de pila + inicial; lo calcula un trigger desde `perfiles_privados` ("Usuario" mientras no haya nombre) [I7]. Protegida |
| avatar_path           | text                 | sí  | ruta en el bucket `avatares`                                                                                                         |
| onboarding_completado | boolean              | no   | default false. Protegida (RPC `completar_onboarding`)                                                                                |
| email_estado          | estado_email_usuario | no   | default `ok`; lo cambia el webhook de Resend. Protegida                                                                              |
| suspendido_at         | timestamptz          | sí  | cuenta suspendida (cualquier rol). Protegida. El motivo está en `decisiones_moderacion`, no aquí [I6]                              |
| baja_at               | timestamptz          | sí  | fecha de la baja. Protegida                                                                                                            |

**`public.perfiles_privados`**: S/U: propio (columnas `nombre`, `apellidos`); S: admin · I: trigger de alta · D: proceso de baja.

| Columna    | Tipo | Nulo | Restricciones / notas                                                                                     |
| ---------- | ---- | ---- | --------------------------------------------------------------------------------------------------------- |
| usuario_id | uuid | no   | PK; FK `perfiles` **CASCADE**                                                                     |
| nombre     | text | sí  | ≤ 50; puede faltar en el primer acceso con Google hasta el onboarding, y `onboarding_ok` lo exige [I7] |
| apellidos  | text | sí  | ≤ 100                                                                                                    |

Sin teléfono en el MVP (minimización: ningún canal lo usa) [D8]. Se añadirá con una migración cuando exista un uso, con su finalidad explicada en `/privacidad`.

**`private.roles_usuario`**: solo funciones, el hook y SQL.

| Columna      | Tipo        | Nulo | Restricciones / notas                                                          |
| ------------ | ----------- | ---- | ------------------------------------------------------------------------------ |
| usuario_id   | uuid        | no   | PK; FK `perfiles` **CASCADE**                                          |
| rol          | rol_usuario | no   |                                                                                |
| asignado_por | uuid        | sí  | null = alta propia; id del admin o "semilla" en el comentario de la migración |

Permisos: `GRANT SELECT` a `supabase_auth_admin` (lo necesita el hook); nada a `anon` ni `authenticated`.

**`public.direcciones`**: direcciones guardadas del cliente. S/I/U/D: propio · S: admin.

| Columna       | Tipo    | Nulo | Restricciones / notas                                                       |
| ------------- | ------- | ---- | --------------------------------------------------------------------------- |
| id            | uuid    | no   | PK                                                                          |
| usuario_id    | uuid    | no   | FK `perfiles` **CASCADE**; `WITH CHECK (usuario_id = auth.uid())` |
| alias         | text    | sí  | ≤ 40 ("Casa")                                                              |
| linea1        | text    | no   | ≤ 120                                                                      |
| linea2        | text    | sí  | ≤ 120                                                                      |
| codigo_postal | text    | no   | `CHECK (codigo_postal ~ '^[0-9]{5}$')`                                    |
| municipio     | text    | no   | default 'Ciudad Real', ≤ 80                                                |
| barrio_id     | uuid    | no   | FK `barrios` **RESTRICT**                                           |
| notas_acceso  | text    | sí  | ≤ 200, filtrado                                                            |
| es_principal  | boolean | no   | default false; índice único parcial `(usuario_id) WHERE es_principal`   |

**`public.metodos_pago`**: tarjetas simuladas (con Stripe: el `PaymentMethod`). S/I/D: propio. Nunca se guarda un número de tarjeta.

| Columna                  | Tipo     | Nulo | Restricciones / notas                                        |
| ------------------------ | -------- | ---- | ------------------------------------------------------------ |
| id                       | uuid     | no   | PK                                                           |
| usuario_id               | uuid     | no   | FK `perfiles` **CASCADE**                            |
| proveedor                | text     | no   | `CHECK (proveedor IN ('simulado','stripe'))`               |
| proveedor_ref            | text     | no   | token del proveedor                                          |
| marca                    | text     | sí  | ≤ 20                                                        |
| ultimos4                 | char(4)  | no   | `CHECK (ultimos4 ~ '^[0-9]{4}$')`                          |
| caduca_mes / caduca_anio | smallint | no   | `CHECK (caduca_mes BETWEEN 1 AND 12)`                      |
| predeterminado           | boolean  | no   | índice único parcial `(usuario_id) WHERE predeterminado` |

**`public.consentimientos`**: condiciones, avisos obligatorios, publicidad y desistimiento. S: propio, admin · I: propio (`WITH CHECK usuario_id = auth.uid() AND version = private.version_vigente(tipo) AND trabajo_id IS NULL AND tipo <> 'inicio_antes_desistimiento'`); el de desistimiento solo lo inserta `aceptar_presupuesto` [C6] · U: propio, solo `retirado_at` y solo para `comunicaciones_comerciales` (trigger) · D: nadie (salvo la purga de cuentas nunca confirmadas, A.10).

| Columna     | Tipo                | Nulo | Restricciones / notas                                                                                                        |
| ----------- | ------------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------- |
| id          | uuid                | no   | PK                                                                                                                           |
| usuario_id  | uuid                | no   | FK `perfiles` **RESTRICT** (prueba del consentimiento; sobrevive anonimizada)                                        |
| tipo        | tipo_consentimiento | no   |                                                                                                                              |
| version     | text                | no   | ≤ 20, versión del texto aceptado                                                                                           |
| aceptado_at | timestamptz         | no   | default `now()`                                                                                                            |
| retirado_at | timestamptz         | sí  | `CHECK (retirado_at IS NULL OR retirado_at >= aceptado_at)`; solo se fija una vez                                          |
| origen      | text                | no   | `CHECK (origen IN ('registro','google_onboarding','bienvenida_avisos','perfil','alta_profesional','aceptar_presupuesto'))` |
| trabajo_id  | uuid                | sí  | FK `trabajos` **RESTRICT**; `CHECK ((tipo = 'inicio_antes_desistimiento') = (trabajo_id IS NOT NULL))` [C6]        |

Índices únicos parciales `(usuario_id, tipo, version) WHERE retirado_at IS NULL AND trabajo_id IS NULL` y `(trabajo_id, tipo) WHERE trabajo_id IS NOT NULL`. Los `avisos_servicio` no se pueden retirar (forman parte del contrato; se dejan de enviar al dar de baja la cuenta). El de desistimiento no se pide si la urgencia de la solicitud es `hoy` (excepción de las reparaciones urgentes que pide el propio cliente; pendiente del abogado).

**`private.datos_fiscales`**: datos fiscales del profesional. Acceso solo con las RPC `guardar_datos_fiscales` (recibe los valores ya cifrados por el servidor) y `mis_datos_fiscales` (devuelve solo los valores enmascarados); admin, por el servidor.

| Columna            | Tipo        | Nulo | Restricciones / notas                                                                                                                     |
| ------------------ | ----------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| usuario_id         | uuid        | no   | PK; FK `perfiles` **RESTRICT** (se conserva el plazo legal)                                                                       |
| tipo               | tipo_fiscal | no   |                                                                                                                                           |
| razon_social       | text        | no   | ≤ 150                                                                                                                                    |
| nif_cifrado        | bytea       | no   | AES-256-GCM (A.1, punto 13)                                                                                                               |
| nif_final          | char(3)     | no   | para mostrar `•••••123X`                                                                                                           |
| iban_cifrado       | bytea       | sí  |                                                                                                                                           |
| iban_final         | char(4)     | sí  | para mostrar `ES12 •••• •••• 1234`                                                                                              |
| clave_version      | smallint    | no   | `CHECK (clave_version > 0)`                                                                                                             |
| alta_confirmada    | boolean     | no   | declara estar dado de alta como autónomo o sociedad                                                                                      |
| datos_dac7_cifrado | bytea       | sí  | JSON cifrado con domicilio fiscal y fecha y lugar de nacimiento; mismo esquema de cifrado que el NIF. Obligatorio para pasar a `activo` |
| conservar_hasta    | date        | sí  | se fija en la baja; la purga borra la fila al llegar la fecha                                                                             |

#### Profesionales

**`public.profesionales`**: perfil profesional y su ficha pública. S (filas): `anon` y `authenticated` si `estado = 'activo'`; propio en cualquier estado; admin · S (columnas para `anon` y `authenticated`): todas salvo `usuario_id`, `resp_suma_min`, `resp_n`, `num_solicitudes`, `num_sin_respuesta`, `num_cancelaciones` e `identidad_verificada_at`; el profesional lee lo suyo completo con `mi_profesional()` [C3] · I: RPC `alta_profesional` · U: propio, solo `nombre_comercial`, `descripcion`, `barrio_base_id`, `radio_km`; `pausado_hasta` con la RPC `pausar_solicitudes` · D: nadie.

| Columna                 | Tipo               | Nulo | Restricciones / notas                                                                                                                                                                                             |
| ----------------------- | ------------------ | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| id                      | uuid               | no   | PK pública                                                                                                                                                                                                       |
| usuario_id              | uuid               | no   | `UNIQUE`; FK `perfiles` **RESTRICT**; nunca se concede a `anon`                                                                                                                                       |
| slug                    | text               | no   | `UNIQUE`; lo genera la función de alta (`juan-m-fontanero-ciudad-real`, con sufijo si se repite). Protegida                                                                                                  |
| nombre_publico          | text               | no   | ≤ 80; trigger. Protegida                                                                                                                                                                                         |
| nombre_comercial        | text               | sí  | ≤ 80, filtrado                                                                                                                                                                                                   |
| descripcion             | text               | sí  | ≤ 1500, filtrado                                                                                                                                                                                                 |
| foto_path               | text               | sí  | ruta en el bucket `publico`; solo se rellena al aprobar la foto. Protegida                                                                                                                                      |
| barrio_base_id          | uuid               | no   | FK `barrios` **RESTRICT** (zona base, nunca su domicilio)                                                                                                                                                 |
| radio_km                | smallint           | no   | default 10, `CHECK (radio_km BETWEEN 1 AND 60)`                                                                                                                                                                 |
| estado                  | estado_profesional | no   | default `alta_incompleta`. Protegida                                                                                                                                                                            |
| puntuacion_media        | numeric(3,2)       | sí  | `CHECK (puntuacion_media BETWEEN 1 AND 5)`; trigger. Protegida                                                                                                                                                  |
| num_resenas             | integer            | no   | default 0, `CHECK (>= 0)`; trigger. Protegida                                                                                                                                                                   |
| num_trabajos            | integer            | no   | default 0, `CHECK (>= 0)`; trigger (trabajos pagados). Protegida                                                                                                                                                |
| resp_suma_min           | bigint             | no   | default 0; trigger. Protegida                                                                                                                                                                                     |
| resp_n                  | integer            | no   | default 0; trigger. Protegida                                                                                                                                                                                     |
| tiempo_respuesta_min    | integer            | sí  | `GENERATED ALWAYS AS (CASE WHEN resp_n > 0 THEN (resp_suma_min / resp_n)::int END) STORED`                                                                                                                      |
| num_solicitudes         | integer            | no   | default 0, `CHECK (>= 0)`; solicitudes recibidas (denominador de la tasa de respuesta) [I9]; trigger. Protegida                                                                                                 |
| num_sin_respuesta       | integer            | no   | default 0, `CHECK (>= 0)`; trabajos que pasaron a `sin_respuesta`; trigger. Protegida                                                                                                                         |
| num_cancelaciones       | integer            | no   | default 0, `CHECK (>= 0)`; cancelaciones del profesional desde `aceptado` más incidencias `no_presentado` resueltas `a_favor_cliente` [M6]; trigger. Protegida                                           |
| pausado_hasta           | date               | sí  | modo vacaciones; no es un estado: el listado y `enviar_solicitud` comprueban `pausado_hasta IS NULL OR pausado_hasta < hoy (Madrid)`, así que no hay nada que reactivar [I12]. Máximo 180 días vista (RPC) |
| identidad_verificada_at | timestamptz        | sí  | la fija `admin_verificar_identidad`. Protegida                                                                                                                                                                  |
| identidad_verificada    | boolean            | no   | default false; trigger; es lo que se muestra en público [I10]. Protegida                                                                                                                                         |
| activo_desde            | timestamptz        | sí  |                                                                                                                                                                                                                   |

`stripe_account_id` se añade en la fase 9, no ahora.

**`public.profesional_servicios`**: tipos que ofrece y precio "desde". S: todos si `activo AND habilitado` y el profesional está activo; propio siempre · I/D: propio · U: propio, solo `precio_desde_cent`, `unidad_precio`, `activo`.

| Columna             | Tipo    | Nulo | Restricciones / notas                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------- | ------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| id                  | uuid    | no   | PK                                                                                                                                                                                                                                                                                                                                                                                                                              |
| profesional_id      | uuid    | no   | FK `profesionales` **CASCADE**                                                                                                                                                                                                                                                                                                                                                                                          |
| tipo_profesional_id | uuid    | no   | FK **RESTRICT**; `UNIQUE (profesional_id, tipo_profesional_id)`                                                                                                                                                                                                                                                                                                                                                         |
| precio_desde_cent   | bigint  | sí  | `CHECK (>= 0)`                                                                                                                                                                                                                                                                                                                                                                                                                |
| unidad_precio       | text    | sí  | `CHECK (unidad_precio IN ('hora','visita','servicio','m2'))`                                                                                                                                                                                                                                                                                                                                                                  |
| habilitado          | boolean | no   | default false; trigger: true si el tipo no exige habilitación o si tiene verificados y en vigor todos los certificados obligatorios, y, si `seguro_rc_obligatorio`, un seguro (`es_seguro`) verificado y en vigor. Se recalcula al cambiar certificados, `tipo_profesional_certificados`, `tipos_profesional.requiere_habilitacion` o `seguro_rc_obligatorio`, y cuando el cron caduca certificados [I11]. Protegida |
| activo              | boolean | no   | default true                                                                                                                                                                                                                                                                                                                                                                                                                    |

En esta tabla y en `zonas_cobertura`, `disponibilidad` y `galeria_fotos`, la lectura de `anon` y de otros usuarios se limita a profesionales `activo` [M2].

**`public.zonas_cobertura`**: barrios que cubre además del radio. Un profesional cubre un barrio si la distancia desde su barrio base es ≤ `radio_km` o si el barrio está en esta tabla; con barrio elegido, el listado excluye a quien no lo cubre [D4]. S: todos (profesionales activos) · I/D: propio.

| Columna        | Tipo | Nulo | Restricciones / notas                                         |
| -------------- | ---- | ---- | ------------------------------------------------------------- |
| id             | uuid | no   | PK                                                            |
| profesional_id | uuid | no   | FK **CASCADE**                                          |
| barrio_id      | uuid | no   | FK **RESTRICT**; `UNIQUE (profesional_id, barrio_id)` |

**`public.disponibilidad`**: franjas semanales. S: todos (profesionales activos) · I/U/D: propio.

| Columna                | Tipo     | Nulo | Restricciones / notas                                         |
| ---------------------- | -------- | ---- | ------------------------------------------------------------- |
| id                     | uuid     | no   | PK                                                            |
| profesional_id         | uuid     | no   | FK **CASCADE**                                          |
| dia_semana             | smallint | no   | `CHECK (dia_semana BETWEEN 1 AND 7)` (ISO, 1 = lunes)       |
| hora_inicio / hora_fin | time     | no   | `CHECK (hora_fin > hora_inicio)`; hora de `Europe/Madrid` |

**`public.certificados`**: habilitaciones y seguro. S: **solo** propio y admin (todas las columnas); las insignias públicas salen de `profesional_insignias` [C3] · I: propio, con `estado = 'pendiente'` · D: propio si `pendiente` · U: RPC de admin.

| Columna             | Tipo               | Nulo | Restricciones / notas                                                         |
| ------------------- | ------------------ | ---- | ----------------------------------------------------------------------------- |
| id                  | uuid               | no   | PK                                                                            |
| profesional_id      | uuid               | no   | FK **CASCADE**                                                          |
| tipo_certificado_id | uuid               | no   | FK **RESTRICT**                                                         |
| archivo_path        | text               | no   | bucket privado `documentos-pro`                                             |
| numero_registro     | text               | sí  | ≤ 60                                                                         |
| emitido_en          | date               | sí  |                                                                               |
| caduca_en           | date               | sí  | `CHECK (caduca_en IS NULL OR emitido_en IS NULL OR caduca_en > emitido_en)` |
| estado              | estado_certificado | no   | default `pendiente`. Protegida                                              |
| motivo_rechazo      | text               | sí  | ≤ 300                                                                        |
| revisado_por        | uuid               | sí  | FK `perfiles` **SET NULL**                                            |
| revisado_at         | timestamptz        | sí  |                                                                               |
| aviso_caducidad_at  | timestamptz        | sí  | email de 30 días enviado                                                     |

**`public.profesional_insignias`**: proyección pública de los certificados verificados [C3]. S: todos (profesionales activos) · I/U/D: solo el trigger de `certificados` (al pasar a `verificado` inserta; al pasar a `caducado` o `rechazado` borra).

| Columna             | Tipo        | Nulo | Restricciones / notas                                                     |
| ------------------- | ----------- | ---- | ------------------------------------------------------------------------- |
| profesional_id      | uuid        | no   | PK compuesta; FK `profesionales` **CASCADE**                      |
| tipo_certificado_id | uuid        | no   | PK compuesta; FK `tipos_certificado` **RESTRICT**; índice propio |
| verificado_at       | timestamptz | no   |                                                                           |
| caduca_en           | date        | sí  |                                                                           |

**`public.verificaciones_identidad`** [D3, I10]. S: propio, admin · I: profesional propio, con `estado = 'pendiente'` · U: RPC `admin_verificar_identidad` · D: nadie.

| Columna        | Tipo                | Nulo | Restricciones / notas                                                                                                                                                            |
| -------------- | ------------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| id             | uuid                | no   | PK                                                                                                                                                                               |
| profesional_id | uuid                | no   | FK `profesionales` **CASCADE**; índice único parcial `(profesional_id) WHERE estado = 'pendiente'`                                                                   |
| archivo_path   | text                | sí  | bucket `documentos-pro`, `{uid}/identidad/{uuid}`; `CHECK ((estado = 'pendiente') = (archivo_path IS NOT NULL))`: al decidir se pone a null y el servidor borra el archivo |
| estado         | estado_verificacion | no   | default `pendiente`; trigger de transiciones                                                                                                                                   |
| revisado_por   | uuid                | sí  | FK `perfiles` **SET NULL**                                                                                                                                               |
| revisado_at    | timestamptz         | sí  |                                                                                                                                                                                  |
| motivo_rechazo | text                | sí  | ≤ 300                                                                                                                                                                           |

**`public.galeria_fotos`**: galería y foto de perfil, con moderación. S (filas): todos si `estado = 'aprobada'` y el profesional está activo; propio siempre; admin · S (columnas para `anon` y `authenticated`): sin `path_pendiente`, `motivo_rechazo` ni `revisado_por`; el profesional ve sus fotos pendientes con `mi_galeria()` [C3] · I: propio, con `estado = 'pendiente'` · U: propio, solo `orden` y `texto_alt` · D: propio.

| Columna        | Tipo              | Nulo | Restricciones / notas                                                                 |
| -------------- | ----------------- | ---- | ------------------------------------------------------------------------------------- |
| id             | uuid              | no   | PK                                                                                    |
| profesional_id | uuid              | no   | FK **CASCADE**                                                                  |
| tipo           | tipo_foto_galeria | no   | default `galeria`; al aprobar una `perfil` se copia a `profesionales.foto_path` |
| path_pendiente | text              | no   | bucket privado `pendiente-moderacion`                                               |
| path_publico   | text              | sí  | bucket `publico`; lo rellena el servidor al aprobar. Protegida                      |
| ancho / alto   | integer           | no   | `CHECK (> 0)`                                                                       |
| texto_alt      | text              | sí  | ≤ 150, filtrado                                                                      |
| orden          | smallint          | no   | default 0                                                                             |
| estado         | estado_moderacion | no   | default `pendiente`. Protegida                                                      |
| motivo_rechazo | text              | sí  | ≤ 300                                                                                |
| revisado_por   | uuid              | sí  | FK `perfiles` **SET NULL**                                                    |
| revisado_at    | timestamptz       | sí  |                                                                                       |

#### Solicitudes y trabajos

**`public.solicitudes`**: S: cliente propio; profesional destinatario solo si `estado = 'enviada'`; admin · I/U: RPC y trigger de alta · D: purga del cron (borradores caducados).

| Columna             | Tipo               | Nulo | Restricciones / notas                                                                                                                                                                                                                                     |
| ------------------- | ------------------ | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| id                  | uuid               | no   | PK                                                                                                                                                                                                                                                        |
| cliente_id          | uuid               | no   | FK `perfiles` **RESTRICT**                                                                                                                                                                                                                        |
| profesional_id      | uuid               | no   | FK `profesionales` **RESTRICT**                                                                                                                                                                                                                   |
| tipo_profesional_id | uuid               | no   | FK **RESTRICT**; el profesional debe ofrecerlo y estar habilitado (se comprueba en la RPC)                                                                                                                                                          |
| titulo              | text               | no   | ≤ 80, filtrado                                                                                                                                                                                                                                           |
| descripcion         | text               | no   | ≤ 2000, filtrado                                                                                                                                                                                                                                         |
| detalles            | jsonb              | no   | default `'{}'`; `CHECK (jsonb_typeof(detalles) = 'object' AND pg_column_size(detalles) <= 4096)`; objeto plano de como máximo 20 claves con valores de texto (≤ 500), número o booleano, validado por el trigger antes de filtrar los textos [I19] |
| urgencia            | urgencia_solicitud | no   |                                                                                                                                                                                                                                                           |
| fecha_preferida     | date               | sí  | `CHECK (fecha_preferida >= (created_at AT TIME ZONE 'Europe/Madrid')::date)`                                                                                                                                                                            |
| barrio_id           | uuid               | no   | FK `barrios` **RESTRICT**                                                                                                                                                                                                                         |
| estado              | estado_solicitud   | no   | default `pendiente_email`                                                                                                                                                                                                                               |
| enviada_at          | timestamptz        | sí  | `CHECK ((estado = 'enviada') = (enviada_at IS NOT NULL))`                                                                                                                                                                                               |
| expira_at           | timestamptz        | sí  | `created_at + retencion_borradores_dias`; null al enviarse                                                                                                                                                                                              |

`enviar_solicitud` comprueba además que el profesional está `activo`, no está pausado, cubre el barrio de la solicitud y no ha bloqueado al cliente. `reenviar_solicitud` copia la solicitud y **copia los archivos** de las fotos a `{cliente_id}/{solicitud_nueva}/…` con la sesión del cliente (la política de lectura depende del `solicitud_id` de la ruta), y pone `fecha_preferida = null` si ya ha pasado [I20].

**`public.solicitud_fotos`**: máximo 6 por solicitud (trigger). S: como la solicitud · I: cliente propio mientras el trabajo esté en `solicitado` o `presupuestado` · D: cliente propio mientras esté en `solicitado`.

| Columna      | Tipo     | Nulo | Restricciones / notas                                                       |
| ------------ | -------- | ---- | --------------------------------------------------------------------------- |
| id           | uuid     | no   | PK                                                                          |
| solicitud_id | uuid     | no   | FK **CASCADE**                                                        |
| path         | text     | no   | bucket privado `solicitudes`, `{cliente_id}/{solicitud_id}/{uuid}.webp` |
| ancho / alto | integer  | no   | `CHECK (> 0)`                                                             |
| orden        | smallint | no   | default 0                                                                   |

**`public.trabajos`**: la máquina de estados del trabajo. S: participantes, admin · I/U: RPC (más el trigger de transiciones) · D: nadie.

| Columna                                                       | Tipo           | Nulo | Restricciones / notas                                                                                                    |
| ------------------------------------------------------------- | -------------- | ---- | ------------------------------------------------------------------------------------------------------------------------ |
| id                                                            | uuid           | no   | PK                                                                                                                       |
| solicitud_id                                                  | uuid           | no   | `UNIQUE`; FK **RESTRICT**                                                                                        |
| cliente_id                                                    | uuid           | no   | FK `perfiles` **RESTRICT**; copiado de la solicitud, inmutable                                                   |
| profesional_id                                                | uuid           | no   | FK `profesionales` **RESTRICT**; inmutable                                                                       |
| estado                                                        | estado_trabajo | no   | default `solicitado`; trigger de transiciones (A.5)                                                                    |
| presupuesto_aceptado_id                                       | uuid           | sí  | FK `presupuestos` **RESTRICT** (se crea después de ambas tablas)                                                |
| fecha_programada                                              | timestamptz    | sí  | del presupuesto aceptado                                                                                                 |
| primera_respuesta_at                                          | timestamptz    | sí  | primer mensaje, presupuesto o rechazo del profesional; alimenta el tiempo medio de respuesta                             |
| iniciado_at / hecho_at / pagado_at / valorado_at / cerrado_at | timestamptz    | sí  | `CHECK` de orden: `hecho_at >= iniciado_at`, `pagado_at >= hecho_at`, `valorado_at >= pagado_at`                 |
| plazo_confirmacion_at                                         | timestamptz    | sí  | primera confirmación + `plazo_autoconfirmacion_h`                                                                     |
| aviso_autoconfirmacion_at                                     | timestamptz    | sí  | aviso previo enviado                                                                                                     |
| recordatorio_enviado_at                                       | timestamptz    | sí  | recordatorio del día anterior enviado; vuelve a null al aceptarse un cambio de fecha                                    |
| recordatorio_sin_respuesta_at                                 | timestamptz    | sí  | recordatorio de 24 h al profesional enviado                                                                              |
| copiado_de_trabajo_id                                         | uuid           | sí  | FK `trabajos` **SET NULL** ("Enviar a otro profesional")                                                         |
| cancelacion_tardia                                            | boolean        | no   | default false; la calcula `cancelar_trabajo` contra la `fecha_programada` vigente y `plazo_cancelacion_gratuita_h` |
| cerrado_por                                                   | uuid           | sí  | FK `perfiles` **SET NULL** (quién rechazó o canceló)                                                          |
| cerrado_por_papel                                             | papel_actor    | sí  | `cliente`, `profesional`, `admin` o `sistema`; las métricas no dependen del perfil [M6]                         |
| motivo_cierre                                                 | text           | sí  | ≤ 300, filtrado (`'inactividad'`, `'baja'` o `'suspension'` cuando cierra el sistema)                             |

**`public.tickets`**: S: participantes, admin · I: RPC.

| Columna         | Tipo | Nulo | Restricciones / notas                                                                         |
| --------------- | ---- | ---- | --------------------------------------------------------------------------------------------- |
| id              | uuid | no   | PK                                                                                            |
| trabajo_id      | uuid | no   | `UNIQUE`; FK **RESTRICT**                                                             |
| codigo          | text | no   | `UNIQUE`, `CHECK (codigo ~ '^TK-[0-9]{4}-[0-9]{6}$')`                                     |
| message_id_raiz | text | no   | `UNIQUE`; `<tk-2026-000123@[DOMINIO]>`, raíz del hilo (`In-Reply-To` / `References`) |

Nota: el código es correlativo y por tanto adivinable. `/trabajo/[ticket]` responde **404** tanto si no existe como si no es tuyo, para no confirmar su existencia.

**`public.trabajo_direcciones`**: foto fija de la dirección exacta, creada al aceptar una visita o el presupuesto [I5]. S: cliente del trabajo siempre; profesional si `private.pro_ve_direccion(trabajo_id)`: el trabajo está en `aceptado`, `en_curso`, `en_incidencia` o `hecho` (minimización: al cobrarse deja de verla), **o** el trabajo sigue en `solicitado` o `presupuestado` y hay una visita `aceptada` o una `realizada` hace menos de 7 días · I: RPC `responder_visita` y `aceptar_presupuesto` · U: solo `aceptar_presupuesto` (dirección elegida y `motivo = 'presupuesto'`) · D: purga a los 12 meses del cierre.

| Columna                                                    | Tipo        | Nulo | Restricciones / notas                          |
| ---------------------------------------------------------- | ----------- | ---- | ---------------------------------------------- |
| trabajo_id                                                 | uuid        | no   | PK; FK **RESTRICT**                      |
| motivo                                                     | text        | no   | `CHECK (motivo IN ('visita','presupuesto'))` |
| linea1 / linea2 / codigo_postal / municipio / notas_acceso | text        | —   | mismas reglas que `direcciones`              |
| barrio_id                                                  | uuid        | no   | FK **RESTRICT**                          |
| compartida_at                                              | timestamptz | no   | default `now()`                              |

**`public.visitas`**: visita de valoración antes del presupuesto (gratuita en el MVP). S: participantes, admin · I/U: RPC (`proponer_visita`, `responder_visita`, `marcar_visita_realizada`, `cancelar_visita`). Solo con el trabajo en `solicitado`. Proponer una visita cuenta como primera respuesta del profesional (`primera_respuesta_at`) [I18].

| Columna                      | Tipo          | Nulo | Restricciones / notas                                                                                                                         |
| ---------------------------- | ------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| id                           | uuid          | no   | PK                                                                                                                                            |
| trabajo_id                   | uuid          | no   | FK `trabajos` **RESTRICT**; índice único parcial `(trabajo_id) WHERE estado IN ('propuesta','aceptada')`                          |
| propuesta_por                | uuid          | no   | FK `perfiles` **RESTRICT**                                                                                                            |
| inicio / fin                 | timestamptz   | no   | `CHECK (fin > inicio AND fin - inicio <= interval '4 hours')`; `inicio > now()` en la RPC; índice `(inicio) WHERE estado = 'aceptada'` |
| estado                       | estado_visita | no   | default `propuesta`; trigger de transiciones                                                                                                |
| notas                        | text          | sí  | ≤ 500, filtrado                                                                                                                              |
| respondida_at / realizada_at | timestamptz   | sí  |                                                                                                                                               |

Una contrapropuesta rechaza la visita vigente y crea otra con `propuesta_por` de quien contrapropone. Cuando el cliente acepta, `responder_visita` recibe `direccion_id` y crea `trabajo_direcciones` con `motivo = 'visita'`.

**`public.cambios_fecha`**: S: participantes, admin · I/U: RPC (`proponer_cambio_fecha`, `responder_cambio_fecha`). Solo con el trabajo en `aceptado` [I18].

| Columna        | Tipo                | Nulo | Restricciones / notas                                                                         |
| -------------- | ------------------- | ---- | --------------------------------------------------------------------------------------------- |
| id             | uuid                | no   | PK                                                                                            |
| trabajo_id     | uuid                | no   | FK **RESTRICT**; índice único parcial `(trabajo_id) WHERE estado = 'propuesto'`     |
| propuesto_por  | uuid                | no   | FK `perfiles` **RESTRICT**                                                            |
| fecha_anterior | timestamptz         | no   | foto fija para el historial                                                                   |
| fecha_nueva    | timestamptz         | no   | `> now()` en la RPC; índice `(fecha_nueva) WHERE estado = 'propuesto'` para la caducidad |
| motivo         | text                | sí  | ≤ 300, filtrado                                                                              |
| estado         | estado_cambio_fecha | no   | default `propuesto`; el cron caduca las propuestas cuya `fecha_nueva` ya ha pasado        |
| respondido_at  | timestamptz         | sí  |                                                                                               |

Al aceptarse se actualiza `trabajos.fecha_programada` y `recordatorio_enviado_at` vuelve a null. Cada cambio queda en `audit_log`.

**`public.confirmaciones`**: S: participantes, admin · I: RPC `marcar_hecho`, cron, admin.

| Columna    | Tipo                | Nulo | Restricciones / notas                                      |
| ---------- | ------------------- | ---- | ---------------------------------------------------------- |
| id         | uuid                | no   | PK                                                         |
| trabajo_id | uuid                | no   | FK **RESTRICT**; `UNIQUE (trabajo_id, parte)`      |
| parte      | parte_trabajo       | no   |                                                            |
| origen     | origen_confirmacion | no   |                                                            |
| usuario_id | uuid                | sí  | FK `perfiles` **SET NULL**; null si es automática |

**`public.trabajo_fotos`**: fotos del resultado, sin EXIF, máximo 10. S: participantes · I: profesional del trabajo en `en_curso` o `hecho`.

| Columna      | Tipo    | Nulo | Restricciones / notas                                           |
| ------------ | ------- | ---- | --------------------------------------------------------------- |
| id           | uuid    | no   | PK                                                              |
| trabajo_id   | uuid    | no   | FK **RESTRICT**                                           |
| subida_por   | uuid    | no   | FK `perfiles` **RESTRICT**                              |
| path         | text    | no   | bucket privado `trabajos`, `{trabajo_id}/fotos/{uuid}.webp` |
| ancho / alto | integer | no   | `CHECK (> 0)`                                                 |

**`public.trabajo_facturas`**: la factura del servicio que emite el profesional. S: participantes, admin · I: profesional del trabajo, desde `hecho` · D: profesional propio mientras `descargada_at` sea null (para corregirla).

| Columna       | Tipo        | Nulo | Restricciones / notas                                     |
| ------------- | ----------- | ---- | --------------------------------------------------------- |
| id            | uuid        | no   | PK                                                        |
| trabajo_id    | uuid        | no   | FK **RESTRICT**; máximo 5 por trabajo (trigger)    |
| subida_por    | uuid        | no   | FK `perfiles` **RESTRICT**                        |
| path          | text        | no   | bucket `trabajos`, `{trabajo_id}/facturas/{uuid}.pdf` |
| descargada_at | timestamptz | sí  | primera descarga del cliente                              |

#### Presupuestos

**`public.presupuestos`**: versionados e inmutables. S: participantes, admin · I/U: RPC. Un trigger impide cambiar cualquier columna salvo `estado`, `respondido_at` y `motivo_rechazo`, y solo en las transiciones permitidas.

| Columna                           | Tipo               | Nulo | Restricciones / notas                                                                                             |
| --------------------------------- | ------------------ | ---- | ----------------------------------------------------------------------------------------------------------------- |
| id                                | uuid               | no   | PK                                                                                                                |
| trabajo_id                        | uuid               | no   | FK **RESTRICT**                                                                                             |
| version                           | smallint           | no   | `CHECK (version >= 1)`; `UNIQUE (trabajo_id, version)` (numeración común a principales y adicionales)       |
| tipo                              | tipo_presupuesto   | no   | default `principal`                                                                                             |
| presupuesto_principal_id          | uuid               | sí  | FK `presupuestos` **RESTRICT**; `CHECK ((tipo = 'adicional') = (presupuesto_principal_id IS NOT NULL))` |
| estado                            | estado_presupuesto | no   | default `enviado`                                                                                               |
| concepto                          | text               | no   | ≤ 120, filtrado                                                                                                  |
| fecha_propuesta                   | timestamptz        | no   |                                                                                                                   |
| duracion_estimada_min             | integer            | no   | `CHECK (duracion_estimada_min BETWEEN 15 AND 129600)`                                                           |
| valido_hasta                      | date               | no   | `CHECK (valido_hasta >= (created_at AT TIME ZONE 'Europe/Madrid')::date)`                                       |
| notas                             | text               | sí  | ≤ 1000, filtrado                                                                                                 |
| base_cent / iva_cent / total_cent | bigint             | no   | `CHECK (>= 0)`, `CHECK (total_cent = base_cent + iva_cent)`                                                   |
| respondido_at                     | timestamptz        | sí  |                                                                                                                   |
| motivo_rechazo                    | text               | sí  | ≤ 300, filtrado                                                                                                  |

Índices únicos parciales: `(trabajo_id) WHERE tipo = 'principal' AND estado = 'aceptado'` (como máximo un principal aceptado), `(trabajo_id) WHERE tipo = 'principal' AND estado = 'enviado'` (como máximo un principal vigente) y `(trabajo_id) WHERE tipo = 'adicional' AND estado = 'enviado'` (como máximo un adicional pendiente) [I17].

**Presupuesto adicional:** solo con el trabajo en `aceptado` o `en_curso` y antes de la primera confirmación de "hecho". No se cobra hasta que el cliente lo acepta; al aceptarlo se autoriza su importe (un movimiento de `autorizacion` con su `presupuesto_id`) y sube `pagos.importe_autorizado_cent`. Si sigue `enviado` cuando el trabajo pasa a `hecho`, pasa a `anulado` automáticamente. Un trigger de restricción `DEFERRABLE INITIALLY DEFERRED` comprueba al hacer commit que hay al menos una partida y que los totales coinciden con la suma de las partidas. Así, el total que envíe el cliente se ignora.

**`public.presupuesto_partidas`**: máximo 30 por presupuesto. S: como el presupuesto · I: solo dentro de la transacción que crea el presupuesto (trigger: `presupuestos.created_at = now()`) · U/D: nunca.

| Columna              | Tipo          | Nulo | Restricciones / notas                                                                                  |
| -------------------- | ------------- | ---- | ------------------------------------------------------------------------------------------------------ |
| id                   | uuid          | no   | PK                                                                                                     |
| presupuesto_id       | uuid          | no   | FK **RESTRICT**                                                                                  |
| orden                | smallint      | no   |                                                                                                        |
| tipo                 | tipo_partida  | no   |                                                                                                        |
| descripcion          | text          | no   | ≤ 200, filtrado                                                                                       |
| cantidad             | numeric(10,2) | no   | `CHECK (cantidad > 0)`                                                                               |
| precio_unitario_cent | bigint        | no   | `CHECK (precio_unitario_cent BETWEEN 0 AND 100000000)` (sin IVA)                                     |
| tipo_iva_codigo      | text          | no   | FK `tipos_iva` **RESTRICT**                                                                    |
| iva_pct              | numeric(5,2)  | no   | foto fija que copia un trigger desde `tipos_iva` (ignora el valor recibido)                          |
| base_cent            | bigint        | no   | `GENERATED ALWAYS AS (round(cantidad * precio_unitario_cent)::bigint) STORED`                        |
| iva_cent             | bigint        | no   | `GENERATED ALWAYS AS (round(round(cantidad * precio_unitario_cent) * iva_pct / 100)::bigint) STORED` |

#### Pagos y recibos

**`public.pagos`**: un pago por trabajo (los adicionales son movimientos del mismo pago). S: participantes, admin · I: RPC `aceptar_presupuesto` · U: RPC, `private.registrar_operacion_pago` y admin (A.1, punto 16) · D: nunca.

| Columna                                                                   | Tipo         | Nulo | Restricciones / notas                                                                                                                               |
| ------------------------------------------------------------------------- | ------------ | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| id                                                                        | uuid         | no   | PK                                                                                                                                                  |
| trabajo_id                                                                | uuid         | no   | `UNIQUE`; FK **RESTRICT**                                                                                                                   |
| presupuesto_id                                                            | uuid         | no   | FK **RESTRICT** (el principal aceptado)                                                                                                       |
| metodo_pago_id                                                            | uuid         | sí  | FK `metodos_pago` **SET NULL**                                                                                                              |
| estado                                                                    | estado_pago  | no   | trigger de transiciones                                                                                                                             |
| importe_autorizado_cent                                                   | bigint       | no   | `CHECK (> 0)`; suma de los presupuestos aceptados (principal + adicionales)                                                                       |
| importe_final_cent                                                        | bigint       | no   | lo que se captura: igual que el autorizado, o menos si una incidencia lo fija; `CHECK (importe_final_cent BETWEEN 0 AND importe_autorizado_cent)` |
| reembolsado_cent                                                          | bigint       | no   | default 0; `CHECK (reembolsado_cent BETWEEN 0 AND importe_final_cent)`                                                                            |
| base_cent / iva_cent                                                      | bigint       | no   | foto fija, acumulada con los adicionales                                                                                                            |
| iva_desglose                                                              | jsonb        | no   | foto fija: `[{codigo, pct, base_cent, iva_cent}]`                                                                                                 |
| comision_pct / comision_iva_pct                                           | numeric(5,2) | no   | foto fija, `CHECK (BETWEEN 0 AND 100)`                                                                                                            |
| comision_incluye_iva                                                      | boolean      | no   | foto fija                                                                                                                                           |
| comision_cent / comision_base_cent / comision_iva_cent                    | bigint       | no   | `CHECK (>= 0)`, `CHECK (comision_base_cent + comision_iva_cent = comision_cent)`                                                                |
| neto_profesional_cent                                                     | bigint       | no   | `CHECK (>= 0)`, `CHECK (comision_cent + neto_profesional_cent = importe_final_cent - reembolsado_cent)`                                         |
| proveedor                                                                 | text         | no   | default 'simulado'                                                                                                                                  |
| proveedor_ref                                                             | text         | sí  |                                                                                                                                                     |
| autorizado_at / capturado_at / liquidado_at / anulado_at / reembolsado_at | timestamptz  | sí  |                                                                                                                                                     |

**Cálculo de la comisión** [I4] (en `numeric`, redondeo al final al alza desde la mitad), sobre `importe_neto = importe_final_cent − reembolsado_cent`:

- si `comision_incluye_iva`: `comision = round(importe_neto × pct / 100)`; `comision_base = round(comision × 100 / (100 + comision_iva_pct))`; `comision_iva = comision − comision_base`;
- si no: `comision_base = round(importe_neto × pct / 100)`; `comision_iva = round(comision_base × comision_iva_pct / 100)`; `comision = comision_base + comision_iva`.

Se recalcula antes de capturar (incidencia con importe final) y tras cada reembolso parcial, siempre con la foto fija de porcentajes. `estado = 'reembolsado'` solo cuando `reembolsado_cent = importe_final_cent`; un reembolso parcial no cambia el estado. La liquidación al profesional se encola con `no_antes_de = capturado_at + dias_retencion_liquidacion` [D5].

**`public.pago_movimientos`**: libro de movimientos, solo inserción. S: admin · I: RPC y `private.registrar_operacion_pago` · U/D: nunca (trigger).

| Columna         | Tipo                 | Nulo | Restricciones / notas                                                                                                                                                                                   |
| --------------- | -------------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| id              | uuid                 | no   | PK                                                                                                                                                                                                      |
| pago_id         | uuid                 | no   | FK **RESTRICT**                                                                                                                                                                                   |
| presupuesto_id  | uuid                 | sí  | FK `presupuestos` **RESTRICT**; en las autorizaciones, el presupuesto (principal o adicional) que se autoriza. En la fase 9, cada adicional es un cargo de Stripe con su `proveedor_ref` [I4] |
| tipo            | tipo_movimiento_pago | no   |                                                                                                                                                                                                         |
| importe_cent    | bigint               | no   | `CHECK (>= 0)`                                                                                                                                                                                        |
| idempotency_key | text                 | no   | `UNIQUE` (`captura:{trabajo_id}`, `liquidacion:{pago_id}`…): repetir la operación no duplica el cobro                                                                                           |
| resultado       | text                 | no   | `CHECK (resultado IN ('ok','error'))`                                                                                                                                                                 |
| error           | text                 | sí  | ≤ 300                                                                                                                                                                                                  |
| proveedor_ref   | text                 | sí  |                                                                                                                                                                                                         |

**`public.recibos`**: inmutables. S: participantes, admin · I: RPC de captura · U/D: nunca.

| Columna     | Tipo        | Nulo | Restricciones / notas                                                                  |
| ----------- | ----------- | ---- | -------------------------------------------------------------------------------------- |
| id          | uuid        | no   | PK                                                                                     |
| numero      | text        | no   | `UNIQUE`, `CHECK (numero ~ '^RC-[0-9]{4}-[0-9]{6}$')`                              |
| serie       | text        | no   | default 'RC'                                                                           |
| anio        | smallint    | no   |                                                                                        |
| correlativo | integer     | no   | `CHECK (> 0)`; `UNIQUE (serie, anio, correlativo)`                                 |
| pago_id     | uuid        | no   | `UNIQUE`; FK **RESTRICT**                                                      |
| trabajo_id  | uuid        | no   | FK **RESTRICT**                                                                  |
| emitido_at  | timestamptz | no   |                                                                                        |
| total_cent  | bigint      | no   |                                                                                        |
| datos       | jsonb       | no   | foto fija: ticket, nombres públicos, partidas (incluidos los adicionales), IVA, total |

El año del número es el de `Europe/Madrid` [I8]. Un reembolso posterior no modifica el recibo: aparece en "Mis cobros", en su email y en `pago_movimientos`. No hay serie de recibos de reembolso en el MVP [M8].

**`private.contadores_numeracion`**: PK `(serie, anio)`; `ultimo integer not null default 0 CHECK (ultimo >= 0)`. Solo `private.siguiente_numero(serie, anio)`.

#### Valoraciones

**`public.resenas`**: S (filas): todos si `visible`; participantes; admin · S (columnas para `anon` y `authenticated`): todas salvo `cliente_id`; quien necesita el cliente lo obtiene de `trabajos.cliente_id` [C3] · I: RPC `crear_resena` · U: RPC `responder_resena` (profesional, una vez) y admin (`visible`, `oculta_motivo`, `respuesta_visible`) · D: nunca. Un trigger `BEFORE INSERT` rechaza la reseña si el trabajo no está `pagado`, si quien la crea no es su cliente, si el pago no está capturado o si han pasado más de `plazo_resena_dias` desde `pagado_at` [M4]: la regla vive en la base de datos, no en la interfaz. Si existe una `senal_fraude` del par cliente-profesional, la reseña nace con `visible = false` y queda pendiente de revisión. `puntuacion_media` y `num_resenas` cuentan solo las visibles, y el trigger salta también al cambiar `visible` [M5].

| Columna              | Tipo        | Nulo | Restricciones / notas                                                                      |
| -------------------- | ----------- | ---- | ------------------------------------------------------------------------------------------ |
| id                   | uuid        | no   | PK                                                                                         |
| trabajo_id           | uuid        | no   | `UNIQUE`; FK **RESTRICT**                                                          |
| profesional_id       | uuid        | no   | FK **RESTRICT**                                                                      |
| cliente_id           | uuid        | no   | FK `perfiles` **RESTRICT**                                                         |
| autor_nombre_publico | text        | no   | ≤ 60; "Laura M." o "Usuario eliminado"                                                    |
| puntuacion           | smallint    | no   | `CHECK (puntuacion BETWEEN 1 AND 5)`                                                     |
| comentario           | text        | sí  | ≤ 1000, filtrado                                                                          |
| visible              | boolean     | no   | default true                                                                               |
| oculta_motivo        | text        | sí  | ≤ 300                                                                                     |
| respuesta            | text        | sí  | ≤ 1000, filtrado; un trigger solo la deja pasar de null a un valor (una única respuesta) |
| respondida_at        | timestamptz | sí  | `CHECK ((respuesta IS NULL) = (respondida_at IS NULL))`                                  |
| respuesta_visible    | boolean     | no   | default true; moderable por el admin                                                       |

#### Chat y notificaciones

**`public.conversaciones`**: una por trabajo. S: participantes, admin · I: RPC.

| Columna           | Tipo        | Nulo | Restricciones / notas             |
| ----------------- | ----------- | ---- | --------------------------------- |
| id                | uuid        | no   | PK                                |
| trabajo_id        | uuid        | no   | `UNIQUE`; FK **RESTRICT** |
| ultimo_mensaje_at | timestamptz | sí  |                                   |

**`public.conversacion_participantes`**: S: participantes de la misma conversación · U: propio, solo `last_read_at` (un trigger solo lo deja avanzar y no más allá de `now()`, y pone `aviso_email_pendiente = false`) · I: RPC.

| Columna               | Tipo          | Nulo | Restricciones / notas                                                          |
| --------------------- | ------------- | ---- | ------------------------------------------------------------------------------ |
| conversacion_id       | uuid          | no   | PK compuesta; FK **CASCADE**                                             |
| usuario_id            | uuid          | no   | PK compuesta; FK `perfiles` **RESTRICT**                               |
| papel                 | parte_trabajo | no   |                                                                                |
| last_read_at          | timestamptz   | sí  |                                                                                |
| aviso_email_pendiente | boolean       | no   | default false; regla "un email por conversación hasta que la abra". Protegida |

**`public.mensajes`**: S: participantes, admin · I: RPC `enviar_mensaje` (límite de peticiones; no se puede escribir en trabajos `rechazado`, `cancelado` o `sin_respuesta` [M3], ni más de 30 días después de `pagado`; un bloqueo impide escribir salvo en trabajos con dinero o compromiso en marcha: `aceptado`, `en_curso`, `en_incidencia` o `hecho` [D7]). El primer mensaje del profesional fija `primera_respuesta_at` · U: nunca, salvo la purga del cuerpo al vencer su plazo de conservación (A.9) · D: nunca.

| Columna           | Tipo         | Nulo | Restricciones / notas                                                                                                |
| ----------------- | ------------ | ---- | -------------------------------------------------------------------------------------------------------------------- |
| id                | uuid         | no   | PK                                                                                                                   |
| conversacion_id   | uuid         | no   | FK **RESTRICT**                                                                                                |
| autor_id          | uuid         | sí  | FK `perfiles` **RESTRICT**; null en mensajes del sistema                                                     |
| tipo              | tipo_mensaje | no   |                                                                                                                      |
| cuerpo            | text         | sí  | ≤ 2000, filtrado; `CHECK (tipo <> 'texto' OR char_length(btrim(cuerpo)) > 0)`                                     |
| presupuesto_id    | uuid         | sí  | FK **RESTRICT**; obligatorio si `tipo = 'tarjeta_presupuesto'`                                               |
| visita_id         | uuid         | sí  | FK `visitas` **RESTRICT**; `CHECK ((tipo = 'tarjeta_visita') = (visita_id IS NOT NULL))` [M9]              |
| cambio_fecha_id   | uuid         | sí  | FK `cambios_fecha` **RESTRICT**; `CHECK ((tipo = 'tarjeta_cambio_fecha') = (cambio_fecha_id IS NOT NULL))` |
| datos             | jsonb        | sí  | contenido de las tarjetas                                                                                            |
| contenia_contacto | boolean      | no   | default false; lo pone el trigger del filtro                                                                         |

`tipo = 'imagen'` exige al menos un `mensaje_adjunto` (trigger de restricción diferido).

**`public.mensaje_adjuntos`**: fotos del chat. S: participantes, admin · I: RPC `enviar_mensaje` con adjuntos · D: purga.

| Columna         | Tipo    | Nulo | Restricciones / notas                                                                                             |
| --------------- | ------- | ---- | ----------------------------------------------------------------------------------------------------------------- |
| id              | uuid    | no   | PK                                                                                                                |
| mensaje_id      | uuid    | no   | FK `mensajes` **CASCADE**                                                                                 |
| conversacion_id | uuid    | no   | FK `conversaciones` **RESTRICT**; desnormalizado para contar las fotos de la conversación con un índice |
| path            | text    | no   | bucket `chat`, `{conversacion_id}/{uuid}.webp`; `CHECK` del prefijo                                         |
| ancho / alto    | integer | no   | `CHECK (> 0)`                                                                                                   |

Trigger: como máximo `max_fotos_chat_mensaje` por mensaje y `max_fotos_chat_conversacion` por conversación.

**`public.notificaciones`**: campana. S: propio · U: propio, solo `leida_at` · I: funciones.

| Columna    | Tipo        | Nulo | Restricciones / notas                                |
| ---------- | ----------- | ---- | ---------------------------------------------------- |
| id         | uuid        | no   | PK                                                   |
| usuario_id | uuid        | no   | FK `perfiles` **CASCADE**                    |
| tipo       | text        | no   | `CHECK` con la lista de eventos de la sección 7.2 |
| titulo     | text        | no   | ≤ 120                                               |
| cuerpo     | text        | sí  | ≤ 300                                               |
| url        | text        | no   | `CHECK (url ~ '^/[^/\\]')` (solo rutas internas)   |
| trabajo_id | uuid        | sí  | FK **SET NULL**                                |
| leida_at   | timestamptz | sí  |                                                      |

#### Incidencias, reportes y bloqueos

**`public.incidencias`**: solo antes del cobro (en `aceptado` o `en_curso`). Las reclamaciones posteriores al pago siguen el procedimiento de `/condiciones`. S: participantes, admin · I: RPC `abrir_incidencia` · U: RPC de admin.

| Columna            | Tipo                  | Nulo | Restricciones / notas                                                                                    |
| ------------------ | --------------------- | ---- | -------------------------------------------------------------------------------------------------------- |
| id                 | uuid                  | no   | PK                                                                                                       |
| trabajo_id         | uuid                  | no   | FK **RESTRICT**; índice único parcial `(trabajo_id) WHERE estado <> 'resuelta'`                |
| abierta_por        | uuid                  | no   | FK `perfiles` **RESTRICT**                                                                       |
| motivo             | motivo_incidencia     | no   |                                                                                                          |
| descripcion        | text                  | no   | ≤ 2000, filtrado                                                                                        |
| estado             | estado_incidencia     | no   | default `abierta`                                                                                      |
| resolucion         | resolucion_incidencia | sí  | `CHECK ((estado = 'resuelta') = (resolucion IS NOT NULL))`                                             |
| importe_final_cent | bigint                | sí  | `CHECK (>= 0)`; lo fija el admin al resolver; no puede superar `pagos.importe_autorizado_cent` (RPC) |
| nota_resolucion    | text                  | sí  | ≤ 1000                                                                                                  |
| resuelta_por       | uuid                  | sí  | FK `perfiles` **SET NULL**                                                                       |
| resuelta_at        | timestamptz           | sí  |                                                                                                          |

**`public.reportes`**: reportes de conversaciones y denuncias de contenido público (también sin cuenta). S: admin · I: RPC `reportar` (participante de la conversación; límite) y `denunciar` (anon o authenticated, con firma del servidor y límite por IP) · U: admin.

| Columna              | Tipo           | Nulo | Restricciones / notas                                                                                                                                  |
| -------------------- | -------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| id                   | uuid           | no   | PK                                                                                                                                                     |
| reportado_por        | uuid           | sí  | FK `perfiles` **RESTRICT**; null en denuncias sin cuenta                                                                                       |
| email_contacto       | text           | sí  | ≤ 254; denuncias sin cuenta (para la respuesta de la DSA); se borra al resolver                                                                       |
| ip_hmac              | text           | sí  | denuncias sin cuenta; se borra al resolver                                                                                                             |
| usuario_reportado_id | uuid           | no   | FK `perfiles` **RESTRICT**; `CHECK (reportado_por IS NULL OR usuario_reportado_id <> reportado_por)`; lo deduce la RPC del objeto denunciado |
| conversacion_id      | uuid           | sí  | FK **SET NULL**                                                                                                                                  |
| mensaje_id           | uuid           | sí  | FK **SET NULL**                                                                                                                                  |
| mensaje_adjunto_id   | uuid           | sí  | FK `mensaje_adjuntos` **SET NULL**                                                                                                             |
| resena_id            | uuid           | sí  | FK `resenas` **SET NULL**                                                                                                                      |
| galeria_foto_id      | uuid           | sí  | FK `galeria_fotos` **SET NULL**                                                                                                                |
| profesional_id       | uuid           | sí  | FK `profesionales` **SET NULL**                                                                                                                |
| motivo               | motivo_reporte | no   |                                                                                                                                                        |
| descripcion          | text           | sí  | ≤ 1000, filtrado                                                                                                                                      |
| estado               | estado_reporte | no   | default `abierto`                                                                                                                                    |
| revisado_por         | uuid           | sí  | FK `perfiles` **SET NULL**                                                                                                                     |
| revisado_at          | timestamptz    | sí  |                                                                                                                                                        |
| nota_admin           | text           | sí  | ≤ 1000                                                                                                                                                |

`CHECK (num_nonnulls(conversacion_id, mensaje_id, mensaje_adjunto_id, resena_id, galeria_foto_id, profesional_id) >= 1)`. Índice `(estado, created_at) WHERE estado = 'abierto'` para la cola de admin.

**`public.bloqueos`**: S/I/D: propio (como `bloqueador_id`). Un usuario bloqueado no puede enviar solicitudes ni abrir conversaciones nuevas con quien le bloqueó, ni escribirle en trabajos sin dinero en marcha (se comprueba en las RPC). En los trabajos en `aceptado`, `en_curso`, `en_incidencia` o `hecho` el chat sigue abierto, y la interfaz ofrece "Tengo un problema" o "Reportar" [D7].

| Columna       | Tipo | Nulo | Restricciones / notas                                                                                      |
| ------------- | ---- | ---- | ---------------------------------------------------------------------------------------------------------- |
| bloqueador_id | uuid | no   | PK compuesta; FK `perfiles` **CASCADE**                                                            |
| bloqueado_id  | uuid | no   | PK compuesta; FK `perfiles` **CASCADE**; índice propio; `CHECK (bloqueado_id <> bloqueador_id)` |

**`public.decisiones_moderacion`**: declaraciones de motivos de la DSA. S: afectado, admin · I: cada RPC de admin que retira contenido, rechaza una foto, oculta una reseña o una respuesta, suspende o reactiva · U: admin (`recurso_estado`, `recurso_resuelto_at`) y servidor (`notificada_at`) · D: nunca (se conserva 6 años, provisional).

| Columna             | Tipo                     | Nulo | Restricciones / notas                                                                  |
| ------------------- | ------------------------ | ---- | -------------------------------------------------------------------------------------- |
| id                  | uuid                     | no   | PK                                                                                     |
| usuario_afectado_id | uuid                     | no   | FK `perfiles` **RESTRICT**; índice `(usuario_afectado_id, created_at DESC)` |
| tipo                | tipo_decision_moderacion | no   |                                                                                        |
| tabla               | text                     | sí  | `CHECK` con la lista de tablas moderables                                            |
| registro_id         | uuid                     | sí  |                                                                                        |
| motivo              | text                     | no   | ≤ 1000, texto claro para el afectado                                                  |
| base                | text                     | no   | `CHECK (base IN ('condiciones','ilegal'))`                                           |
| decidido_por        | uuid                     | sí  | FK `perfiles` **SET NULL**                                                     |
| notificada_at       | timestamptz              | sí  | email y aviso en la web enviados                                                       |
| recurso_estado      | estado_recurso           | sí  |                                                                                        |
| recurso_resuelto_at | timestamptz              | sí  |                                                                                        |

El recurso se presenta desde `/contacto?decision={id}` (sin cuenta, porque una cuenta suspendida no puede iniciar sesión) y queda en `private.consultas_soporte.decision_id` [I14].

#### Operación (esquema `private`)

**`private.email_outbox`**

| Columna                  | Tipo              | Nulo | Restricciones / notas                                                                                                                                                                                 |
| ------------------------ | ----------------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| id                       | uuid              | no   | PK                                                                                                                                                                                                    |
| idempotency_key          | text              | no   | `UNIQUE` (`presupuesto_recibido:{presupuesto_id}`, `chat:{conversacion_id}:{usuario_id}:{last_read_at}`…)                                                                                      |
| destinatario_tipo        | tipo_destinatario | no   | default `usuario` [I2]                                                                                                                                                                              |
| destinatario_id          | uuid              | sí  | FK `perfiles` **SET NULL**; `CHECK ((destinatario_tipo = 'usuario') = (destinatario_id IS NOT NULL))`                                                                                       |
| destinatario_ref         | uuid              | sí  | id de la fila de `lista_espera`, `reportes` o `consultas_soporte`; `CHECK ((destinatario_tipo <> 'usuario') = (destinatario_ref IS NOT NULL))`. El email se resuelve desde esa fila al enviar |
| plantilla                | text              | no   | `CHECK` con la lista de plantillas de la sección 7.2                                                                                                                                               |
| categoria                | categoria_email   | no   | los `comercial` solo se encolan con el consentimiento vigente                                                                                                                                       |
| datos                    | jsonb             | no   | datos de la plantilla, ya filtrados; nunca NIF, IBAN ni contacto de la otra parte. Se vacía (`'{}'`) a los 30 días de enviado [I2]                                                                |
| trabajo_id               | uuid              | sí  | FK `trabajos` **SET NULL**                                                                                                                                                                    |
| asunto                   | text              | no   | ≤ 200, con `[TK-…]` si hay ticket                                                                                                                                                                 |
| message_id / in_reply_to | text              | sí  | cabeceras del hilo                                                                                                                                                                                    |
| estado                   | estado_email      | no   | default `pendiente`                                                                                                                                                                                 |
| intentos                 | smallint          | no   | default 0, `CHECK (intentos >= 0)`; el máximo (`email_max_intentos`) lo aplica la función [I2]                                                                                                  |
| ultimo_error             | text              | sí  | ≤ 500, sin datos personales                                                                                                                                                                          |
| proximo_intento_at       | timestamptz       | no   | default `now()`                                                                                                                                                                                     |
| reclamado_at             | timestamptz       | sí  | cuándo pasó a `enviando`; el despachador recupera las filas con más de 10 minutos                                                                                                                |
| enviado_at               | timestamptz       | sí  |                                                                                                                                                                                                       |
| enviado_a                | text              | sí  | email al que se envió (se purga con la fila)                                                                                                                                                         |
| proveedor_id             | text              | sí  | id de Resend; `UNIQUE`                                                                                                                                                                              |

**`private.email_eventos`**: webhook de Resend.

| Columna      | Tipo              | Nulo | Restricciones / notas                                            |
| ------------ | ----------------- | ---- | ---------------------------------------------------------------- |
| id           | uuid              | no   | PK                                                               |
| outbox_id    | uuid              | sí  | FK **SET NULL**                                            |
| proveedor_id | text              | no   |                                                                  |
| tipo         | tipo_evento_email | no   | `rebotado` y `spam` actualizan `perfiles.email_estado`     |
| webhook_id   | text              | no   | `UNIQUE` (id de Svix: el mismo evento no se procesa dos veces) |
| ocurrido_at  | timestamptz       | no   |                                                                  |

**`private.emails_capturados`**: solo para el `EmailProvider` de test y el modo demo (staging). La bandeja "Emails enviados" del modo demo lo lee con la RPC `demo_mis_emails()`, que devuelve solo los emails del usuario y falla si `configuracion.modo_demo` no es `true`.

| Columna               | Tipo | Nulo | Restricciones / notas             |
| --------------------- | ---- | ---- | --------------------------------- |
| id                    | uuid | no   | PK                                |
| outbox_id             | uuid | sí  | FK **CASCADE**              |
| destinatario_id       | uuid | sí  | FK `perfiles` **CASCADE** |
| asunto / html / texto | text | no   |                                   |

**`private.filtro_detecciones`**

| Columna         | Tipo         | Nulo | Restricciones / notas                                                                               |
| --------------- | ------------ | ---- | --------------------------------------------------------------------------------------------------- |
| id              | uuid         | no   | PK                                                                                                  |
| usuario_id      | uuid         | sí  | FK `perfiles` **SET NULL**; índice `(usuario_id, created_at)` para detectar reincidentes |
| origen          | origen_texto | no   |                                                                                                     |
| registro_id     | uuid         | no   | fila afectada                                                                                       |
| conversacion_id | uuid         | sí  | FK **SET NULL**                                                                               |
| tipos           | text[]       | no   | `CHECK (tipos <@ ARRAY['telefono','email','url','red_social'])`                                   |

**`private.moderacion_originales`**

| Columna        | Tipo        | Nulo | Restricciones / notas                                              |
| -------------- | ----------- | ---- | ------------------------------------------------------------------ |
| id             | uuid        | no   | PK                                                                 |
| deteccion_id   | uuid        | no   | FK **CASCADE**                                               |
| campo          | text        | no   | `tabla.columna`                                                  |
| texto_original | text        | no   | ≤ 4000                                                            |
| expira_at      | timestamptz | no   | `created_at + retencion_moderacion_meses`; índice para la purga |

**`private.audit_log`**: solo inserción. `REVOKE UPDATE, DELETE, TRUNCATE` a todos los roles de aplicación, y un trigger que lanza una excepción ante `UPDATE` o `DELETE`.

| Columna         | Tipo   | Nulo | Restricciones / notas                                                                      |
| --------------- | ------ | ---- | ------------------------------------------------------------------------------------------ |
| id              | bigint | no   | PK `GENERATED ALWAYS AS IDENTITY` (interna, nunca sale por la API)                       |
| actor_id        | uuid   | sí  | null = sistema o cron                                                                      |
| actor_rol       | text   | no   | `CHECK (actor_rol IN ('cliente','profesional','admin','sistema'))`                       |
| accion          | text   | no   | `trabajo.transicion`, `transicion_rechazada`, `certificado.verificar`, `admin.*`… |
| tabla           | text   | no   |                                                                                            |
| registro_id     | uuid   | sí  | índice `(tabla, registro_id)`                                                           |
| antes / despues | jsonb  | sí  | solo los campos relevantes; nunca NIF, IBAN ni textos de mensajes                          |

Las transiciones rechazadas también se registran: la RPC captura el error en una subtransacción, escribe la fila con `private.registrar_rechazo()` y devuelve el código de error sin relanzarlo (A.1, punto 1) [C1].

**`private.rate_limits`**: PK `(clave, ventana_inicio)`; `contador integer not null CHECK (contador > 0)`; índice en `ventana_inicio` para la purga. Solo `private.consumir_limite(clave, accion)`, que hace `INSERT … ON CONFLICT DO UPDATE SET contador = contador + 1 RETURNING contador` y lanza `RATE_LIMIT` si se supera el límite. La RPC que la llama captura esa excepción y devuelve `{"ok": false, "codigo": "RATE_LIMIT"}` (la Server Action lo convierte en 429). Para anónimos, la clave usa el `ip_hmac` firmado por el servidor (A.1, punto 12), así que no se pueden inventar claves para esquivar el límite ni llenar la tabla.

**`private.configuracion`**: `clave text PK`, `valor jsonb not null`, `descripcion text`, `actualizado_por uuid`. Claves en A.9. La parte pública (versiones de los textos legales, comisión, plazos) se lee con `public.config_publica()`, que devuelve solo una lista cerrada de claves (nunca `server_rpc_secret`).

**`private.pago_operaciones`**: cola del procesador de pagos [C2]. Solo funciones y el procesador (`service_role`).

| Columna            | Tipo                  | Nulo | Restricciones / notas                                                                                                            |
| ------------------ | --------------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------- |
| id                 | uuid                  | no   | PK                                                                                                                               |
| pago_id            | uuid                  | no   | FK `pagos` **RESTRICT**                                                                                                  |
| tipo               | tipo_movimiento_pago  | no   | `captura`, `reembolso`, `anulacion` o `liquidacion` (la autorización simulada es síncrona)                             |
| importe_cent       | bigint                | no   | `CHECK (> 0)`                                                                                                                  |
| idempotency_key    | text                  | no   | `UNIQUE` (`captura:{trabajo_id}`, `liquidacion:{pago_id}`, `reembolso:{pago_id}:{n}`…); se envía también al proveedor |
| estado             | estado_operacion_pago | no   | default `pendiente`                                                                                                            |
| intentos           | smallint              | no   | default 0, `CHECK (>= 0)`; máximo 3 (después el pago pasa a `fallido` y se avisa en `/admin`)                            |
| proximo_intento_at | timestamptz           | no   | default `now()`; índice `(proximo_intento_at) WHERE estado = 'pendiente'`                                                   |
| no_antes_de        | timestamptz           | sí  | liquidación con retención [D5]                                                                                                 |
| reclamado_at       | timestamptz           | sí  | recuperación de operaciones atascadas en `procesando`                                                                         |
| ultimo_error       | text                  | sí  | ≤ 300, sin datos personales                                                                                                     |

**`private.lista_espera`** [I13]. Solo la RPC `apuntarse_lista_espera` (con firma del servidor) y el cron.

| Columna             | Tipo        | Nulo | Restricciones / notas                                                                                      |
| ------------------- | ----------- | ---- | ---------------------------------------------------------------------------------------------------------- |
| id                  | uuid        | no   | PK                                                                                                         |
| email               | text        | no   | ≤ 254, en minúsculas                                                                                     |
| barrio_id           | uuid        | sí  | FK `barrios` **CASCADE**                                                                           |
| municipio_texto     | text        | sí  | ≤ 80, para quien está fuera de la zona; `CHECK (barrio_id IS NOT NULL OR municipio_texto IS NOT NULL)` |
| tipo_profesional_id | uuid        | sí  | FK `tipos_profesional` **CASCADE**                                                                 |
| version_texto       | text        | no   | versión de la primera capa informativa aceptada (prueba del consentimiento)                               |
| avisado_at          | timestamptz | sí  | al avisar, la fila se borra tras el envío                                                                 |
| expira_at           | timestamptz | no   | `created_at + retencion_lista_espera_meses`; índice para la purga                                       |

`UNIQUE NULLS NOT DISTINCT (email, barrio_id, municipio_texto, tipo_profesional_id)`.

**`private.consultas_soporte`**. Solo la RPC `crear_consulta` (firma del servidor si no hay sesión) y el admin.

| Columna        | Tipo            | Nulo | Restricciones / notas                                                            |
| -------------- | --------------- | ---- | -------------------------------------------------------------------------------- |
| id             | uuid            | no   | PK                                                                               |
| usuario_id     | uuid            | sí  | FK `perfiles` **SET NULL**                                               |
| email          | text            | sí  | ≤ 254; `CHECK (usuario_id IS NOT NULL OR email IS NOT NULL)`                  |
| asunto         | text            | no   | ≤ 120                                                                           |
| mensaje        | text            | no   | ≤ 2000                                                                          |
| decision_id    | uuid            | sí  | FK `decisiones_moderacion` **SET NULL** (recurso de una decisión) [I14] |
| estado         | estado_consulta | no   | default `abierta`                                                              |
| respuesta      | text            | sí  | ≤ 4000                                                                          |
| respondida_por | uuid            | sí  | FK `perfiles` **SET NULL**                                               |
| respondida_at  | timestamptz     | sí  |                                                                                  |
| expira_at      | timestamptz     | no   | `created_at + 24 meses`                                                        |

**`private.invitaciones`** y **`private.invitacion_usos`** [I16]. La invitación se exige en el onboarding (claim `invitacion_ok`), con email y con Google, solo si `configuracion.beta_cerrada = true`.

| Tabla               | Columnas                                                                                                                                                                                                                           |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `invitaciones`    | `codigo text PK CHECK (codigo ~ '^[A-HJ-NP-Z2-9]{12,}$')`, `usos_max smallint not null default 1`, `usos smallint not null default 0 CHECK (usos BETWEEN 0 AND usos_max)`, `expira_at timestamptz`, `nota text` (≤ 200) |
| `invitacion_usos` | `codigo` (FK **CASCADE**), `usuario_id` (FK `perfiles` **CASCADE**, índice propio), PK compuesta                                                                                                                |

**`private.huellas_registro`** [I15]: `id uuid PK`, `usuario_id` (FK `perfiles` **CASCADE**), `ip_hmac text not null` (índice), `created_at`. La rellena el servidor en el registro y en el primer acceso con Google. Conservación: 24 meses.

**`private.senales_fraude`**: `id uuid PK`, `cliente_id` y `profesional_id` (FK `perfiles` **CASCADE**; índice `(cliente_id, profesional_id)`), `tipo text CHECK (tipo IN ('misma_ip','mismo_metodo_pago','misma_huella'))`, `detalle jsonb` (sin IP en claro), `revisada_at`. Se comparan las `huellas_registro` y, en la fase 9, la huella de tarjeta de Stripe (`metodos_pago.huella`, que se añade entonces). Conservación: 24 meses.

#### Vistas y funciones de lectura públicas

- **`public.v_profesionales_publicos`** (`security_invoker = true`): `id`, `slug`, `nombre_publico`, `foto_path`, `descripcion`, `barrio_base` (nombre), `radio_km`, `puntuacion_media`, `num_resenas`, `num_trabajos`, `tiempo_respuesta_min`, `identidad_verificada`, `pausado_hasta`. Solo profesionales `activo`. No toca `perfiles` ni `auth.users`.
- **`public.v_resenas_publicas`** (`security_invoker = true`): reseñas visibles con `autor_nombre_publico`, `puntuacion`, `comentario`, `created_at`, `profesional_id` y, si `respuesta_visible`, `respuesta` y `respondida_at`.
- **`public.buscar_profesionales(tipo_slug, barrio_cliente_id, orden, verificados, puntuacion_min, distancia_max_km, disponible_en, limite, desplazamiento)`** (`STABLE`, `SECURITY INVOKER`): calcula la distancia con Haversine entre los barrios y devuelve las filas de la vista con `distancia_km`, `precio_desde_cent` y las insignias. Solo incluye `profesional_servicios` con `activo AND habilitado`, profesionales no pausados y, con barrio elegido, solo a quien cubre ese barrio (`distancia ≤ radio_km` o barrio en `zonas_cobertura`) [D4]. Sin barrio, el orden "Más cerca" no está disponible y D vale 0 para todos.
- **Orden "Recomendados"** (lo que explica `/como-ordenamos`; los pesos están en `configuracion` y no hay posiciones de pago): `0,40·R + 0,25·T + 0,20·D + 0,10·V + 0,05·P`, donde R = puntuación bayesiana normalizada `((5·4,0 + Σ estrellas) / (5 + n) − 1) / 4`; T = `ln(1 + trabajos) / ln(1 + máximo de trabajos del listado)`; D = `1 − min(distancia, 15) / 15`; V = 1 si tiene la identidad verificada o alguna insignia; P combina rapidez y tasa de respuesta [I9]: `0,5·(1 − min(tiempo de respuesta, 1440) / 1440) + 0,5·(1 − (num_sin_respuesta + 1) / (num_solicitudes + 2))` (sin tiempo de respuesta todavía, la primera mitad vale 0,5). Empates: más trabajos y después `id`. Como `anon` no puede leer `num_solicitudes` ni `num_sin_respuesta` (C3), `buscar_profesionales` sigue siendo `SECURITY INVOKER` y obtiene P de `private.termino_respuesta(profesional_id)` (`STABLE`, `SECURITY DEFINER`, `SET search_path = ''`, con comentario), que devuelve solo el número entre 0 y 1, nunca los contadores. `anon` y `authenticated` tienen `EXECUTE` sobre ella.
- **`public.autocompletar(q)`** (`STABLE`): similitud trigram sobre `palabras_clave.termino_norm` con `public.normalizar(q)`, máximo 8 resultados `{tipo, seccion}`. El Route Handler aplica antes el límite por IP.

### A.5 Máquinas de estado

Las transiciones las hacen las funciones de A.6. El trigger `BEFORE UPDATE OF estado` de cada tabla vuelve a comprobar la tabla de transiciones y el actor (`auth.uid()`, `user_role`, o `current_setting('app.actor', true) = 'sistema'`, que solo fijan las funciones del cron, del despachador y del procesador de pagos).

**Trabajo (`trabajos.estado`)**

| De                                | A                 | Quién                        | Cómo y efectos                                                                                                                                                                                                                                                                                                           |
| --------------------------------- | ----------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| (nuevo)                           | `solicitado`    | cliente                       | `enviar_solicitud`: crea trabajo, ticket, conversación, participantes, tarjeta de solicitud, notificación y emails "solicitud enviada" y "nueva solicitud"; `num_solicitudes + 1`                                                                                                                                   |
| `solicitado`                    | `solicitado`    | participantes                 | visitas de valoración (`proponer_visita`, `responder_visita`, `marcar_visita_realizada`): no cambian el estado del trabajo; la primera respuesta del profesional (mensaje, visita, presupuesto o rechazo) fija `primera_respuesta_at`                                                                            |
| `solicitado`                    | `presupuestado` | profesional                   | `enviar_presupuesto` (fija `primera_respuesta_at` si estaba vacío)                                                                                                                                                                                                                                                   |
| `presupuestado`                 | `presupuestado` | profesional                   | `enviar_presupuesto` con versión nueva; la anterior pasa a `sustituido`                                                                                                                                                                                                                                              |
| `presupuestado`                 | `solicitado`    | cliente / sistema             | `rechazar_presupuesto` (el profesional puede enviar otra versión) / cron: el presupuesto caduca                                                                                                                                                                                                                        |
| `solicitado`                    | `rechazado`     | profesional                   | `rechazar_solicitud(motivo)`                                                                                                                                                                                                                                                                                            |
| `solicitado`                    | `sin_respuesta` | sistema                       | cron, cuando pasan `plazo_sin_respuesta_h` sin `primera_respuesta_at`: email al cliente con otros profesionales recomendados; `num_sin_respuesta + 1`                                                                                                                                                               |
| `solicitado`, `presupuestado` | `cancelado`     | cliente                       | `cancelar_trabajo(motivo)`; el presupuesto vigente pasa a `anulado`                                                                                                                                                                                                                                                   |
| `solicitado`, `presupuestado` | `cancelado`     | sistema                       | inactividad: `plazo_inactividad_dias` sin presupuesto vigente ni visita pendiente o aceptada [D9]; o baja o suspensión de una de las partes [I6, I7]. Email a los dos                                                                                                                                                  |
| `presupuestado`                 | `aceptado`      | cliente                       | `aceptar_presupuesto(presupuesto_id, direccion_id, metodo_pago_id, acepta_inicio_antes)`: presupuesto `aceptado`, pago `autorizado` (síncrono con el proveedor simulado), consentimiento de desistimiento (salvo urgencia `hoy`), crea o actualiza `trabajo_direcciones` y envía la dirección al profesional |
| `aceptado`                      | `en_curso`      | profesional / sistema         | `iniciar_trabajo` / cron el día de `fecha_programada` / implícito en el primer `marcar_hecho` (fija `iniciado_at`)                                                                                                                                                                                              |
| `aceptado`                      | `cancelado`     | cliente, profesional o admin  | `cancelar_trabajo(motivo)`; calcula `cancelacion_tardia` si cancela el cliente; `num_cancelaciones + 1` si cancela el profesional; encola la `anulacion` del pago                                                                                                                                                 |
| `aceptado`, `en_curso`        | `en_incidencia` | cliente o profesional         | `abrir_incidencia`; detiene la confirmación automática (`plazo_confirmacion_at = null`)                                                                                                                                                                                                                             |
| `en_curso`                      | `hecho`         | sistema                       | al registrarse la segunda confirmación (de usuario, automática a las 72 h o de admin): **encola la captura** por `importe_final_cent` y anula el adicional `enviado` si lo hay [C2, I17]                                                                                                                      |
| `en_incidencia`                 | `en_curso`      | admin                         | `admin_resolver_incidencia`; si ya había una confirmación, `plazo_confirmacion_at` se recalcula desde la resolución [M7]                                                                                                                                                                                           |
| `en_incidencia`                 | `hecho`         | admin                         | `admin_resolver_incidencia` con `importe_final_cent`; inserta las confirmaciones que falten con `origen = 'admin'` y encola la captura                                                                                                                                                                              |
| `en_incidencia`                 | `cancelado`     | admin                         | `admin_resolver_incidencia`; encola la `anulacion` del pago                                                                                                                                                                                                                                                           |
| `hecho`                         | `pagado`        | sistema (procesador de pagos) | `private.registrar_operacion_pago` con la captura correcta: pago `capturado`, recibo con número correlativo, emails de recibo, `num_trabajos + 1`, liquidación encolada con retención [D5]                                                                                                                       |
| `pagado`                        | `valorado`      | sistema                       | al insertarse la reseña                                                                                                                                                                                                                                                                                                  |

Estados finales: `valorado`, `rechazado`, `cancelado`, `sin_respuesta` (y `pagado` si el cliente no valora en `plazo_resena_dias`). Cualquier otra transición se rechaza y queda en `audit_log`. Si la captura falla tres veces, el trabajo sigue en `hecho`, el pago pasa a `fallido` y aparece una alerta en `/admin`.

**Confirmación automática (con un cron al día):** cuando una parte confirma, `plazo_confirmacion_at = now() + 72 h`. El cron confirma la parte que falte en su primera ejecución después del plazo, y envía el aviso en la ejecución anterior. Además, al abrir la pantalla del trabajo el servidor llama a `private.autoconfirmar_si_vencido(trabajo_id)`, así que si alguien entra después de las 72 h no tiene que esperar al cron. La confirmación automática funciona en los dos sentidos.

**Presupuesto principal:** `enviado → aceptado | rechazado | sustituido | caducado | anulado`. **Adicional:** `enviado → aceptado | rechazado | caducado | anulado`. Todos los demás estados son finales. Un presupuesto `aceptado` no cambia nunca.

**Pago:** `autorizado → capturado | anulado | fallido`; `capturado → liquidado | reembolsado`; `liquidado → reembolsado` (solo admin); `fallido → capturado` (admin, reintento manual). Los reembolsos parciales y las autorizaciones de adicionales son movimientos y no cambian el estado [I4]. La liquidación al profesional la hace el procesador de pagos (`liquidarProfesional` simulado) cuando vence `no_antes_de`.

**Certificado:** `pendiente → verificado | rechazado` (admin); `verificado → caducado` (cron, cuando `caduca_en < hoy`); `verificado → rechazado` (admin, revocación). Cada cambio actualiza `profesional_insignias` y recalcula `profesional_servicios.habilitado`.

**Foto de galería:** `pendiente → aprobada | rechazada` (admin); `aprobada → rechazada` (admin, retirada). Al aprobar, el servidor copia el archivo al bucket `publico`; al rechazar o retirar, lo borra de ahí.

**Verificación de identidad:** `pendiente → verificada | rechazada` (admin). Al decidir, el servidor borra el archivo y `archivo_path` pasa a null.

**Profesional:** `alta_incompleta → activo` (sistema, cuando tiene datos fiscales con los de DAC7, barrio, al menos un servicio, las condiciones de profesional aceptadas, la **identidad verificada** [D3] y, si `seguro_rc_obligatorio`, el seguro verificado); `activo ↔ suspendido` (admin); cualquier estado `→ baja` (baja de la cuenta). El modo vacaciones no es un estado (`pausado_hasta`).

**Solicitud:** `pendiente_email → enviada` (cliente, con email confirmado, avisos aceptados e invitación si hay beta cerrada). Las que siguen en `pendiente_email` a los 7 días se borran.

**Visita:** `propuesta → aceptada | rechazada | cancelada`; `aceptada → realizada | cancelada`.

**Cambio de fecha:** `propuesto → aceptado | rechazado | caducado`.

**Incidencia:** `abierta → en_revision → resuelta` (admin; también `abierta → resuelta`).

**Recurso de una decisión de moderación:** `pendiente → estimado | desestimado` (admin).

**Email de la outbox:** `pendiente → enviando` (despachador, `SKIP LOCKED`) `→ enviado`, o `→ pendiente` con `intentos + 1` y `proximo_intento_at` más tarde, o `→ fallido` al alcanzar `email_max_intentos`; `enviando → pendiente` si lleva más de 10 minutos reclamado; `pendiente → descartado` si el destinatario dio de baja la cuenta o retiró el consentimiento comercial.

**Operación de pago:** `pendiente → procesando → ok`, o `→ pendiente` con `intentos + 1`, o `→ error` al tercer intento; `procesando → pendiente` si lleva más de 10 minutos reclamada.

### A.6 Funciones

Todas `SECURITY DEFINER`, `SET search_path = ''`, con comentario, salvo las indicadas como `SECURITY INVOKER`. "Límite" indica que llaman a `private.consumir_limite`. "Firma" indica que exigen la firma del servidor (A.1, punto 12). Todas devuelven el resultado de las convenciones (`{"ok": …}`).

| Función                                                                                                                                                                                                                                                                                                                                                                                                   | Ejecutable por                                                        | Qué hace                                                                                                                                                                                                                                                                                                                                                      |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `crear_solicitud(…)`                                                                                                                                                                                                                                                                                                                                                                                    | authenticated (cliente)                                               | Crea la solicitud en `pendiente_email`; límite                                                                                                                                                                                                                                                                                                              |
| `enviar_solicitud(solicitud_id)`                                                                                                                                                                                                                                                                                                                                                                         | authenticated (cliente con email confirmado, avisos e invitación)    | Ver A.5; límite                                                                                                                                                                                                                                                                                                                                               |
| `reenviar_solicitud(trabajo_id, profesional_id)`                                                                                                                                                                                                                                                                                                                                                         | authenticated (cliente)                                               | Desde `sin_respuesta`, `rechazado` o `cancelado` por inactividad: copia la solicitud en un trabajo nuevo (`copiado_de_trabajo_id`); límite `solicitud`                                                                                                                                                                                              |
| `rechazar_solicitud`, `enviar_presupuesto(trabajo_id, datos, partidas jsonb)`                                                                                                                                                                                                                                                                                                                          | authenticated (profesional del trabajo)                               | Calcula los totales en SQL; límite en presupuestos                                                                                                                                                                                                                                                                                                            |
| `enviar_presupuesto_adicional`, `aceptar_presupuesto_adicional`, `rechazar_presupuesto_adicional`                                                                                                                                                                                                                                                                                                    | profesional / cliente del trabajo                                     | Reglas de A.4 (presupuestos)                                                                                                                                                                                                                                                                                                                                   |
| `aceptar_presupuesto`, `rechazar_presupuesto`, `cancelar_trabajo`                                                                                                                                                                                                                                                                                                                                    | authenticated (participante según A.5)                               |                                                                                                                                                                                                                                                                                                                                                                |
| `proponer_visita`, `responder_visita(visita_id, accion, direccion_id?, inicio?, fin?)`, `marcar_visita_realizada`, `cancelar_visita`                                                                                                                                                                                                                                                               | participante según el caso                                           | Límite `visita`                                                                                                                                                                                                                                                                                                                                             |
| `proponer_cambio_fecha`, `responder_cambio_fecha`                                                                                                                                                                                                                                                                                                                                                      | participante                                                          | Límite `cambio_fecha`                                                                                                                                                                                                                                                                                                                                       |
| `iniciar_trabajo`, `marcar_hecho(trabajo_id)`, `abrir_incidencia`                                                                                                                                                                                                                                                                                                                                    | authenticated (participante)                                          | `marcar_hecho` puede encolar la captura                                                                                                                                                                                                                                                                                                                      |
| `crear_resena(trabajo_id, puntuacion, comentario)`                                                                                                                                                                                                                                                                                                                                                       | authenticated (cliente)                                               |                                                                                                                                                                                                                                                                                                                                                                |
| `responder_resena(resena_id, respuesta)`                                                                                                                                                                                                                                                                                                                                                                 | authenticated (profesional del trabajo)                               | Una sola vez                                                                                                                                                                                                                                                                                                                                                   |
| `enviar_mensaje(conversacion_id, cuerpo, adjuntos?)`                                                                                                                                                                                                                                                                                                                                                     | authenticated (participante)                                          | Límite; email agrupado al otro participante                                                                                                                                                                                                                                                                                                                   |
| `reportar(…)`, `bloquear(usuario_id)`, `desbloquear(usuario_id)`                                                                                                                                                                                                                                                                                                                                    | authenticated                                                         | Límite en reportes                                                                                                                                                                                                                                                                                                                                            |
| `denunciar(…, firma)`                                                                                                                                                                                                                                                                                                                                                                                   | anon, authenticated                                                   | Denuncia de perfil, reseña, foto o respuesta; firma; límite por IP                                                                                                                                                                                                                                                                                           |
| `apuntarse_lista_espera(…, firma)`                                                                                                                                                                                                                                                                                                                                                                      | anon, authenticated                                                   | Firma; límite por IP                                                                                                                                                                                                                                                                                                                                          |
| `crear_consulta(…, firma?)`                                                                                                                                                                                                                                                                                                                                                                             | anon, authenticated                                                   | Firma si no hay sesión; límite                                                                                                                                                                                                                                                                                                                               |
| `usar_invitacion(codigo)`                                                                                                                                                                                                                                                                                                                                                                                | authenticated                                                         | Bloqueo de fila sobre la invitación; límite                                                                                                                                                                                                                                                                                                                  |
| `aceptar_consentimientos(tipos[])`, `retirar_comunicaciones()`                                                                                                                                                                                                                                                                                                                                         | authenticated                                                         | Versión vigente desde `configuracion`                                                                                                                                                                                                                                                                                                                       |
| `completar_onboarding(rol, nombre)`                                                                                                                                                                                                                                                                                                                                                                      | authenticated sin onboarding                                          | Solo `cliente` o `profesional`, una vez                                                                                                                                                                                                                                                                                                                    |
| `alta_profesional(…)`, `guardar_datos_fiscales(…)`, `mis_datos_fiscales()`, `pausar_solicitudes(hasta)`                                                                                                                                                                                                                                                                                          | authenticated (profesional)                                           |                                                                                                                                                                                                                                                                                                                                                                |
| `mi_cuenta()`, `mi_profesional()`, `mi_galeria()`                                                                                                                                                                                                                                                                                                                                                    | authenticated                                                         | Lectura de las columnas propias que no se conceden por permisos de columna [C3]                                                                                                                                                                                                                                                                                |
| `exportar_mis_datos()`                                                                                                                                                                                                                                                                                                                                                                                   | authenticated                                                         | JSON con todo lo del usuario: perfil, datos privados, direcciones, consentimientos, solicitudes, trabajos, presupuestos, visitas, cambios de fecha, pagos, recibos, reseñas y respuestas, **sus** mensajes y adjuntos, notificaciones, decisiones de moderación que le afectan y datos fiscales enmascarados. De la otra parte solo su nombre público |
| `eliminar_mi_cuenta()`                                                                                                                                                                                                                                                                                                                                                                                   | authenticated                                                         | A.10                                                                                                                                                                                                                                                                                                                                                           |
| `emails_de_trabajo(trabajo_id)`                                                                                                                                                                                                                                                                                                                                                                          | authenticated (participante)                                          | Historial de emails propios del ticket: plantilla, asunto, fecha y estado                                                                                                                                                                                                                                                                                      |
| `config_publica()`                                                                                                                                                                                                                                                                                                                                                                                       | anon, authenticated                                                   | Lista cerrada de claves                                                                                                                                                                                                                                                                                                                                        |
| `buscar_profesionales(…)`, `autocompletar(q)`                                                                                                                                                                                                                                                                                                                                                         | anon, authenticated                                                   | Lectura, `SECURITY INVOKER`                                                                                                                                                                                                                                                                                                                                  |
| `rate_limit_ip(accion, ip_hmac, firma)`                                                                                                                                                                                                                                                                                                                                                                  | anon, authenticated                                                   | Lo llama el servidor antes de login, registro, recuperación, reenvío y autocompletado; firma                                                                                                                                                                                                                                                                 |
| `admin_revisar_certificado`, `admin_moderar_foto`, `admin_verificar_identidad`, `admin_resolver_incidencia`, `admin_revisar_reporte`, `admin_ocultar_resena`, `admin_moderar_respuesta_resena`, `admin_suspender_usuario`, `admin_reactivar_usuario`, `admin_reembolsar(pago_id, importe)`, `admin_resolver_recurso`, `admin_responder_consulta`, `admin_metricas(desde, hasta)` | authenticated + `private.es_admin()`                                | Todas registran en `audit_log`; las que retiran contenido o suspenden crean la `decision_moderacion`. `admin_metricas` devuelve solo agregados                                                                                                                                                                                                           |
| `admin_exportar_dac7(anio, trimestre)`                                                                                                                                                                                                                                                                                                                                                                   | servidor                                                              | El descifrado se hace en el servidor, nunca en SQL                                                                                                                                                                                                                                                                                                             |
| `private.cron_*`, `private.reclamar_emails(n)`, `private.registrar_envio`, `private.registrar_evento_email`, `private.purgar_caducados()`                                                                                                                                                                                                                                                        | service_role                                                          | Cron, despachador y webhook de Resend                                                                                                                                                                                                                                                                                                                          |
| `private.reclamar_operaciones_pago(n)`, `private.registrar_operacion_pago(…)`                                                                                                                                                                                                                                                                                                                         | service_role                                                          | Procesador de pagos [C2]                                                                                                                                                                                                                                                                                                                                       |
| `private.es_admin()`, `private.mi_profesional_id()`, `private.es_participante(trabajo_id)`, `private.pro_ve_direccion(trabajo_id)`, `private.termino_respuesta(profesional_id)`                                                                                                                                                                                                                  | anon, authenticated (desde las políticas y `buscar_profesionales`) | `STABLE`; auxiliares                                                                                                                                                                                                                                                                                                                                         |
| `private.verificar_firma_servidor(…)`, `private.consumir_limite(…)`, `private.encolar_email(…)`, `private.encolar_operacion_pago(…)`, `private.registrar_rechazo(…)`                                                                                                                                                                                                                        | solo otras funciones                                                  | Sin `EXECUTE` para ningún rol de la API                                                                                                                                                                                                                                                                                                                     |
| `private.custom_access_token_hook(event)`                                                                                                                                                                                                                                                                                                                                                                | supabase_auth_admin                                                   | Claims de A.1, punto 5                                                                                                                                                                                                                                                                                                                                         |
| `private.handle_new_user()`                                                                                                                                                                                                                                                                                                                                                                              | trigger `BEFORE INSERT` en `auth.users`                           | Alta (perfil, datos privados, rol, borrador) [I7]                                                                                                                                                                                                                                                                                                              |
| `private.on_email_confirmado()`                                                                                                                                                                                                                                                                                                                                                                          | trigger `AFTER UPDATE` en `auth.users`                            | Email de bienvenida al confirmar (o al crear con Google)                                                                                                                                                                                                                                                                                                       |
| `private.on_auth_user_deleted()`                                                                                                                                                                                                                                                                                                                                                                         | trigger `AFTER DELETE` en `auth.users`                            | Cuenta nunca confirmada: borra perfil y dependencias; borrado manual de una cuenta activa: anonimiza como en A.10 [I7]                                                                                                                                                                                                                                         |

`admin_suspender_profesional` (v1) desaparece: la sustituye `admin_suspender_usuario` [I6].

### A.7 Matriz de permisos (resumen)

| Tabla                                                                                                                                          | anon                                        | cliente                                                                                                      | profesional                                              | admin (aal2)          | Escrituras de estado      |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------- | --------------------- | ------------------------- |
| Catálogo (secciones, `seccion_tipos`, tipos, palabras, barrios, certificados exigidos)                                                      | S                                           | S                                                                                                            | S                                                        | S/I/U/D               | —                        |
| `tipos_iva`                                                                                                                                  | —                                          | S                                                                                                            | S                                                        | S/I/U/D               | —                        |
| `perfiles`                                                                                                                                   | —                                          | S propio y contraparte (`id`, `nombre_mostrar`, `avatar_path`) · U `avatar_path` · `mi_cuenta()` | ídem                                                    | S                     | trigger / baja            |
| `perfiles_privados`, `direcciones`, `metodos_pago`                                                                                       | —                                          | propio                                                                                                       | propio                                                   | S                     | —                        |
| `consentimientos`                                                                                                                            | —                                          | S/I propio (tipos generales) · U `retirado_at` comercial                                                  | ídem                                                    | S                     | RPC (desistimiento)       |
| `profesionales`                                                                                                                              | S activos (columnas públicas)              | S activos                                                                                                    | S/U propio (columnas permitidas) · `mi_profesional()` | S                     | RPC                       |
| `profesional_servicios`, `zonas_cobertura`, `disponibilidad`                                                                             | S de activos                                | S de activos                                                                                                 | CRUD propio                                              | S                     | —                        |
| `profesional_insignias`                                                                                                                      | S de activos                                | ídem                                                                                                        | ídem                                                    | S                     | trigger                   |
| `certificados`                                                                                                                               | —                                          | —                                                                                                           | S/I/D propio (pendiente)                                 | S + RPC               | RPC admin                 |
| `verificaciones_identidad`                                                                                                                   | —                                          | —                                                                                                           | S/I propio                                               | S + RPC               | RPC admin                 |
| `galeria_fotos`                                                                                                                              | S aprobadas de activos (columnas públicas) | ídem                                                                                                        | CRUD propio (sin estado) · `mi_galeria()`             | S + RPC               | RPC admin                 |
| `solicitudes`, `solicitud_fotos`                                                                                                           | —                                          | S propio · fotos I/D                                                                                        | S las suyas enviadas                                     | S                     | RPC                       |
| `trabajos`, `tickets`, `conversaciones`, `confirmaciones`, `presupuestos`, `partidas`, `recibos`, `visitas`, `cambios_fecha` | —                                          | S participante                                                                                               | S participante                                           | S                     | RPC                       |
| `trabajo_direcciones`                                                                                                                        | —                                          | S                                                                                                            | S según `pro_ve_direccion`                            | S                     | RPC                       |
| `trabajo_fotos`                                                                                                                              | —                                          | S participante                                                                                               | S participante + I                                       | S                     | —                        |
| `trabajo_facturas`                                                                                                                           | —                                          | S participante                                                                                               | S participante + I/D propio                              | S                     | —                        |
| `pagos`                                                                                                                                      | —                                          | S participante                                                                                               | S participante                                           | S                     | RPC / procesador de pagos |
| `pago_movimientos`                                                                                                                           | —                                          | —                                                                                                           | —                                                       | S                     | RPC / procesador de pagos |
| `resenas`                                                                                                                                    | S visibles (sin `cliente_id`)             | S (sin `cliente_id`) + RPC                                                                                 | S (sin `cliente_id`) + RPC respuesta                   | S/U visible           | RPC                       |
| `mensajes`, `mensaje_adjuntos`                                                                                                             | —                                          | S participante + RPC                                                                                         | S participante + RPC                                     | S                     | RPC                       |
| `conversacion_participantes`                                                                                                                 | —                                          | S · U `last_read_at` propio                                                                               | ídem                                                    | S                     | —                        |
| `notificaciones`                                                                                                                             | —                                          | S/U `leida_at` propio                                                                                      | ídem                                                    | —                    | funciones                 |
| `incidencias`                                                                                                                                | —                                          | S participante + RPC                                                                                         | ídem                                                    | S + RPC               | RPC                       |
| `reportes`                                                                                                                                   | RPC `denunciar`                           | RPC                                                                                                          | RPC                                                      | S/U                   | RPC                       |
| `bloqueos`                                                                                                                                   | —                                          | S/I/D propio                                                                                                 | ídem                                                    | S                     | —                        |
| `decisiones_moderacion`                                                                                                                      | —                                          | S propio                                                                                                     | S propio                                                 | S/I/U                 | RPC admin                 |
| Todo `private`                                                                                                                               | —                                          | —                                                                                                           | —                                                       | por el servidor y RPC | funciones / servidor      |

Todas las políticas: separadas por operación, con `TO anon` o `TO authenticated`, con `WITH CHECK` en `INSERT` y `UPDATE`, y con `(select auth.uid())`, `(select auth.jwt())` y `(select private.mi_profesional_id())` envueltos en subconsulta. Las políticas de los usuarios rechazan además las sesiones con el claim `cuenta_bloqueada`.

### A.8 Storage, tiempo real e índices

**Buckets** (rutas siempre con nombre UUID generado por el servidor; tipo comprobado por el contenido; `allowed_mime_types` y `file_size_limit` configurados en el bucket):

| Bucket                   | Público | Contenido                                                                                        | Escribe                                   | Lee                                   |
| ------------------------ | -------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------- | ------------------------------------- |
| `publico`              | sí      | galería y fotos de perfil **aprobadas**                                                   | solo servidor (al aprobar)                | todos                                 |
| `pendiente-moderacion` | no       | fotos de galería o de perfil sin aprobar                                                        | profesional en `{uid}/…`               | propio, admin                         |
| `avatares`             | no       | avatar del cliente                                                                               | propio en `{uid}/…`                    | propio, contraparte (URL firmada)     |
| `solicitudes`          | no       | fotos de la solicitud                                                                            | cliente en `{uid}/{solicitud_id}/…`    | cliente y profesional de la solicitud |
| `chat`                 | no       | fotos del chat (JPEG, PNG, WebP; ≤ 5 MB)                                                        | participantes en `{conversacion_id}/…` | participantes, admin                  |
| `trabajos`             | no       | fotos del resultado (`{trabajo_id}/fotos/…`) y facturas en PDF (`{trabajo_id}/facturas/…`) | profesional del trabajo                   | participantes, admin                  |
| `documentos-pro`       | no       | certificados, seguro (PDF, JPEG, PNG) y documento de identidad (`{uid}/identidad/…`)          | profesional en `{uid}/…`               | propio, admin; URLs firmadas de 5 min |

Riesgos residuales documentados [I20]: quien suba un archivo directamente a Storage sin pasar por el servidor puede saltarse el borrado de EXIF de **su propia** foto y, hasta que el cron borra los objetos huérfanos (sin fila que los referencie, a las 24 h), los máximos de fotos. El bucket limita tipo y tamaño, y la ruta obliga a usar su carpeta.

**Canales de Realtime** (Broadcast privado; políticas sobre `realtime.messages` con `realtime.topic()`):

| Topic                 | Eventos                                                                         | Recibir (SELECT)  | Enviar (INSERT)                               |
| --------------------- | ------------------------------------------------------------------------------- | ----------------- | --------------------------------------------- |
| `conversacion:{id}` | `mensaje` (trigger; con imágenes, solo las rutas), `escribiendo` (cliente) | participantes     | participantes, solo el evento `escribiendo` |
| `usuario:{uid}`     | `notificacion` (trigger)                                                      | el propio usuario | nadie desde el cliente                        |

**Índices** (además del índice de cada clave foránea, de la segunda columna de las PK compuestas y de los `UNIQUE`; cada uno con un comentario en la migración que explique la consulta que acelera):

- `palabras_clave USING gin (termino_norm gin_trgm_ops)`: autocompletado.
- `profesional_servicios (tipo_profesional_id) WHERE activo AND habilitado`: listado por tipo.
- `profesionales (estado) WHERE estado = 'activo'`: listados y sitemap.
- `disponibilidad (profesional_id, dia_semana)`: filtro de disponibilidad.
- `trabajos (cliente_id, estado)` y `trabajos (profesional_id, estado)`: "Mis trabajos" y "Trabajos activos".
- `trabajos (plazo_confirmacion_at) WHERE estado = 'en_curso'`, `trabajos (fecha_programada) WHERE estado IN ('aceptado','en_curso')` y `trabajos (created_at) WHERE estado IN ('solicitado','presupuestado')`: cron (confirmaciones, recordatorios, sin respuesta e inactividad).
- `solicitudes (expira_at) WHERE estado = 'pendiente_email'`: purga.
- `mensajes (conversacion_id, created_at DESC)`: chat.
- `mensaje_adjuntos (conversacion_id)`: máximo de fotos por conversación.
- `conversacion_participantes (usuario_id)`: bandeja de mensajes y no leídos.
- `notificaciones (usuario_id, created_at DESC)` y `notificaciones (usuario_id) WHERE leida_at IS NULL`: campana y contador.
- `resenas (profesional_id, created_at DESC) WHERE visible`: perfil público.
- `certificados (caduca_en) WHERE estado = 'verificado'` y `certificados (estado) WHERE estado = 'pendiente'`: cron y cola de admin.
- `verificaciones_identidad (created_at) WHERE estado = 'pendiente'`: cola de admin.
- `galeria_fotos (created_at) WHERE estado = 'pendiente'`: cola de moderación.
- `reportes (estado, created_at) WHERE estado = 'abierto'`: cola de admin.
- `visitas (inicio) WHERE estado = 'aceptada'` y `cambios_fecha (fecha_nueva) WHERE estado = 'propuesto'`: cron.
- `private.email_outbox (proximo_intento_at) WHERE estado = 'pendiente'` y `(reclamado_at) WHERE estado = 'enviando'`: despachador.
- `private.pago_operaciones (proximo_intento_at) WHERE estado = 'pendiente'` y `(reclamado_at) WHERE estado = 'procesando'`: procesador de pagos.
- `private.audit_log (tabla, registro_id)` y `(created_at)`: consulta de auditoría.
- `private.rate_limits (ventana_inicio)`, `private.moderacion_originales (expira_at)`, `private.lista_espera (expira_at)` y `private.consultas_soporte (expira_at)`: purgas.
- `private.huellas_registro (ip_hmac)`: señales de fraude.

### A.9 Configuración, plazos de conservación y cron

**Claves de `private.configuracion`** (la migración inicial las crea con estos valores; `COMISION_PCT` del entorno solo da el valor inicial, y el arranque avisa si no coincide):

| Clave                                                                                                                                                                                                              | Valor inicial                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `comision_pct`                                                                                                                                                                                                   | 10 en staging y desarrollo; 0 en la beta cerrada de producción [D6]                                                                                                                                                                                                                                                                                                                                                                            |
| `comision_iva_pct` / `comision_incluye_iva`                                                                                                                                                                    | 21 / true (pendiente del gestor)                                                                                                                                                                                                                                                                                                                                                                                                                |
| `plazo_autoconfirmacion_h` / `aviso_autoconfirmacion_h`                                                                                                                                                        | 72 / 24                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `plazo_recordatorio_sin_respuesta_h` / `plazo_sin_respuesta_h`                                                                                                                                                 | 24 / 48                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `plazo_cancelacion_gratuita_h`                                                                                                                                                                                   | 24                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `plazo_inactividad_dias`                                                                                                                                                                                         | 30 [D9]                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `plazo_resena_dias`                                                                                                                                                                                              | 30 [M4]                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `dias_retencion_liquidacion`                                                                                                                                                                                     | 3 [D5]                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `email_max_intentos`                                                                                                                                                                                             | 3                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `seguro_rc_obligatorio`                                                                                                                                                                                          | false                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `max_fotos_chat_mensaje` / `max_fotos_chat_conversacion`                                                                                                                                                       | 5 / 50                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `retencion_lista_espera_meses`                                                                                                                                                                                   | 12                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `limites`                                                                                                                                                                                                        | `{"registro":[5,"1 hour"], "login":[10,"15 minutes"], "recuperar":[3,"1 hour"], "reenviar_email":[3,"1 hour"], "solicitud":[10,"1 day"], "mensaje":[30,"1 minute"], "presupuesto":[20,"1 hour"], "reporte":[5,"1 day"], "autocompletar":[60,"1 minute"], "subida":[30,"1 hour"], "denuncia":[5,"1 day"], "lista_espera":[5,"1 day"], "consulta":[5,"1 day"], "visita":[10,"1 day"], "cambio_fecha":[10,"1 day"], "invitacion":[10,"1 hour"]}` |
| `pesos_recomendados`                                                                                                                                                                                             | `{"R":0.40,"T":0.25,"D":0.20,"V":0.10,"P":0.05}`                                                                                                                                                                                                                                                                                                                                                                                              |
| `version_condiciones_uso`, `version_privacidad`, `version_avisos_servicio`, `version_comunicaciones_comerciales`, `version_condiciones_profesional`, `version_desistimiento`, `version_lista_espera` | `"2026-01"`                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `db_alerta_pct`                                                                                                                                                                                                  | 70                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `modo_demo`                                                                                                                                                                                                      | `false` (solo `true` en staging)                                                                                                                                                                                                                                                                                                                                                                                                            |
| `beta_cerrada`                                                                                                                                                                                                   | `true` hasta la fase 9 [I16]                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `server_rpc_secret`                                                                                                                                                                                              | sin valor en la migración ni en la semilla: lo carga el despliegue desde `SERVER_RPC_SECRET`. Nunca la devuelve `config_publica()` [C5]                                                                                                                                                                                                                                                                                                    |

**Plazos de conservación** (aplicados por `private.purgar_caducados()`; los marcados como provisionales los valida el abogado):

| Dato                                                                                   | Plazo                                                                          | Acción                                                              |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| Solicitudes en `pendiente_email` y usuarios de Auth sin confirmar                    | 7 días                                                                        | borrar (con sus consentimientos, A.10)                               |
| `moderacion_originales`                                                              | 12 meses                                                                       | borrar                                                               |
| `email_outbox.datos`                                                                 | 30 días tras el envío                                                        | vaciar [I2]                                                          |
| `email_outbox` enviados o descartados, y sus `email_eventos`                       | 12 meses                                                                       | borrar                                                               |
| `trabajo_direcciones`                                                                | 12 meses desde `cerrado_at`, `pagado_at` o `valorado_at`                 | borrar                                                               |
| Fotos del chat (`mensaje_adjuntos` y archivos) y `trabajo_fotos`                   | 12 meses desde el cierre del trabajo                                           | borrar (provisional)                                                 |
| Cuerpo de los mensajes del chat                                                        | 5 años desde el cierre del trabajo (prescripción de las acciones personales) | vaciar el cuerpo y dejar la tarjeta (provisional)                    |
| `trabajo_facturas`                                                                   | plazo fiscal que indique el abogado (provisional: 6 años)                     | borrar                                                               |
| Imagen del documento de identidad                                                      | al decidir                                                                     | borrar                                                               |
| `notificaciones`                                                                     | 12 meses                                                                       | borrar                                                               |
| `rate_limits`                                                                        | ventanas de más de 1 día                                                     | borrar                                                               |
| `emails_capturados`                                                                  | 30 días                                                                       | borrar                                                               |
| `lista_espera`                                                                       | al avisar o a los 12 meses                                                     | borrar                                                               |
| `consultas_soporte`                                                                  | 24 meses                                                                       | borrar                                                               |
| `reportes`                                                                           | 24 meses; `email_contacto` e `ip_hmac` al resolver                         | borrar (provisional)                                                 |
| `huellas_registro` y `senales_fraude`                                              | 24 meses                                                                       | borrar (provisional)                                                 |
| `decisiones_moderacion`                                                              | 6 años                                                                        | borrar (provisional)                                                 |
| Objetos de Storage sin fila que los referencie                                         | 24 h                                                                           | borrar [I20]                                                         |
| Cuenta dada de baja                                                                    | inmediato                                                                      | anonimizar (A.10); el cron borra el usuario de Auth en menos de 24 h |
| `datos_fiscales`, `pagos`, `recibos`, `pago_movimientos`, `pago_operaciones` | plazo legal **pendiente del abogado** (provisional: 6 años)             | conservar; después, borrar los fiscales y anonimizar el resto       |
| `audit_log`                                                                          | igual que los datos fiscales                                                   | conservar                                                            |

**Tareas del cron** (`/api/cron/tareas`, cada hora en producción y una vez al día en Hobby; un solo Route Handler que llama en orden a funciones idempotentes, cada una con `FOR UPDATE SKIP LOCKED`, y que avisa al monitor de cron al empezar y al terminar):

1. Pasar a `en_curso` los trabajos del día.
2. Enviar los recordatorios del día siguiente.
3. Enviar el recordatorio de solicitud sin responder (24 h) y pasar a `sin_respuesta` las de 48 h.
4. Cancelar por inactividad [D9].
5. Caducar presupuestos y cambios de fecha vencidos.
6. Enviar los avisos y hacer las confirmaciones automáticas a las 72 h (que encolan la captura).
7. Procesar `pago_operaciones` pendientes (capturas, anulaciones, reembolsos y liquidaciones vencidas) y recuperar las atascadas.
8. Caducar certificados y avisar de los que caducan en 30 días.
9. Avisar a la lista de espera cuando haya profesionales en su zona o tipo.
10. Reintentar los emails pendientes y recuperar los atascados.
11. Borrar de Auth las cuentas dadas de baja y las no confirmadas (por la API de admin).
12. Aplicar los plazos de conservación y borrar los objetos de Storage huérfanos.
13. Medir el tamaño de la base de datos y avisar a partir del 70 %.

(La tarea de v1 "reactivar a los profesionales pausados" desaparece: la pausa es una fecha, no un estado [I12].)

### A.10 Baja de cuenta

1. La Server Action borra los archivos del usuario en Storage (avatar, documentos, galería, fotos de solicitudes sin trabajo).
2. Llama a `eliminar_mi_cuenta()`, que **se niega** si hay trabajos en `aceptado`, `en_curso`, `en_incidencia` o `hecho` (hay dinero o un compromiso en marcha) y, si no, en una transacción:
   - cancela (sistema, `motivo_cierre = 'baja'`) los trabajos en `solicitado` o `presupuestado` y avisa a la otra parte [I7];
   - borra `perfiles_privados`, `direcciones`, `metodos_pago`, `bloqueos`, `notificaciones`, `disponibilidad`, `zonas_cobertura`, `galeria_fotos`, `profesional_insignias` y las `verificaciones_identidad` pendientes;
   - borra las solicitudes en `pendiente_email`;
   - anonimiza `perfiles` (`nombre_mostrar = 'Usuario eliminado'`, `avatar_path = null`, `baja_at = now()`), `profesionales` (`nombre_publico = 'Usuario eliminado'`, sin descripción ni foto, `slug = 'eliminado-' || id`, `estado = 'baja'`), `resenas.autor_nombre_publico` y el texto de sus respuestas a reseñas;
   - retira los consentimientos y descarta los emails pendientes;
   - en `datos_fiscales` fija `conservar_hasta` si hubo pagos, o borra la fila si no los hubo;
   - registra la baja en `audit_log`.
3. Cierra la sesión. El cron borra el usuario de Auth (y con él el email) en menos de 24 h. Mientras tanto, `proxy.ts` (claim `cuenta_bloqueada`) y las funciones rechazan cualquier sesión cuyo perfil tenga `baja_at`.
4. Se conservan anonimizados: trabajos, presupuestos, pagos, recibos, reseñas, mensajes (el autor aparece como "Usuario eliminado"), consentimientos y decisiones de moderación, con los plazos de A.9.

**Cuentas que nunca se confirman** (a los 7 días, o descartadas por el identity linking de Google, sección 6.2): no hay nada que anonimizar. Al borrarse de Auth, `private.on_auth_user_deleted()` borra el perfil y todas sus dependencias, incluidos los `consentimientos` (que son `RESTRICT`, así que se borran antes de forma explícita) [I7].

**Suspensión** (`admin_suspender_usuario`): fija `perfiles.suspendido_at` y, si es profesional, `profesionales.estado = 'suspendido'`; crea la `decision_moderacion`; cancela (sistema, `motivo_cierre = 'suspension'`) sus trabajos en `solicitado` o `presupuestado` avisando a la otra parte; deja los trabajos con dinero en marcha para que el admin los resuelva (aparecen en `/admin`), y el servidor bloquea la cuenta en Auth (`ban_duration`) [I6].

### A.11 Riesgos residuales y decisiones abiertas

- **Un rol por usuario.** Un profesional que quiera contratar a otro necesitaría una segunda cuenta. Ampliarlo a varios roles más adelante es una migración sencilla (`roles_usuario` con PK compuesta y un claim con un array).
- **Triggers en `auth.users`** (`BEFORE INSERT`, `AFTER UPDATE`, `AFTER DELETE`): se comprueba en la fase 1b que la versión de Supabase los permite con funciones `SECURITY DEFINER` propiedad de `postgres`, y que el hook está registrado en `supabase/config.toml` y en el panel. Si una versión futura lo impide, la alternativa es el Auth Hook "before user created".
- **Dos implementaciones del filtro de contacto** (TypeScript y SQL): el fichero de casos compartido es lo que impide que se separen. Cualquier caso nuevo va a ese fichero.
- **`SERVER_RPC_SECRET` dentro de la base de datos**: aparece en los `pg_dump` (cifrados). Si se filtra, permite saltarse Turnstile y los límites de las RPC anónimas, no leer datos. Se rota cambiando la variable y la fila de configuración.
- **`autocompletar` sin firma**: se puede llamar por la Data API sin el límite por IP. Es solo lectura con índice GIN; si se abusa, se le añade firma.
- **Claims del JWT con hasta 15 minutos de retraso** tras una suspensión o un cambio de versión de los textos legales; las funciones lo comprueban otra vez en la base de datos y la suspensión bloquea además la sesión en Auth.
- **Subida directa a Storage** (A.8) y **fotos del chat sin moderación previa**: riesgos asumidos, cubiertos por los límites del bucket, la purga de huérfanos, el aviso, el botón de reportar y la sanción en las condiciones.
- **IVA del 10 %**, **IVA de la comisión y figura de comisionista**: pendientes del gestor; el cálculo es configurable.
- **Plazos legales de conservación** (datos fiscales, mensajes, facturas, reportes, decisiones de moderación): pendientes del abogado; valores provisionales en A.9.
- **Derecho de desistimiento:** el texto de la casilla y la excepción de las reparaciones urgentes los valida el abogado.
- **Datos de DAC7** (fecha y lugar de nacimiento, domicilio): solo de profesionales, cifrados y únicamente para la declaración. En la fase 9, DAC7 sigue exigiendo el identificador de la cuenta donde se paga al profesional: hay que comprobar si Stripe lo da completo; si no, se sigue guardando el IBAN cifrado [I21].
- **Pagos reales (fase 9):** autorización con Stripe (cobro al aceptar y retención de fondos, plazos máximos y contracargos), un cargo por adicional y huella de tarjeta para las señales de fraude.
- **Lanzamiento:** con `PAGOS_PROVEEDOR=simulado` solo hay beta cerrada por invitación. El lanzamiento público exige la fase 9 y la checklist de lanzamiento del README.

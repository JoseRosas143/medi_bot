# Benson · J R Dental

Bot de recepción para WhatsApp. Next.js recibe mensajes de Meta, Supabase guarda el catálogo y el estado de las conversaciones, y Google Calendar administra las citas.

## Configuración

1. Usa Node.js 24 y ejecuta `npm ci`. Usa [.env.example](.env.example) como guía para las variables locales y las de Vercel.
2. Configura `WHATSAPP_APP_SECRET` con el secreto de la app de Meta que firmó el webhook. Conserva el token de verificación existente. En Meta, suscribe el evento `messages` a `/api/webhook/whatsapp`.
3. En un Supabase nuevo, aplica [el esquema base](supabase/schema.sql) seguido de [las migraciones](supabase/migrations/) en orden. En una base existente, consulta el historial antes de aplicar migraciones. El bot usa la clave de servidor. Los roles públicos no tienen acceso a estas tablas.
4. Usa una cuenta de servicio con permiso para hacer cambios en Google Calendar. El horario de reserva predeterminado es de 09:00 a 19:00 y cada cita dura 45 minutos. Los bloqueos, cierres y días de descanso se respetan cuando están marcados como ocupados en Calendar.
5. Despliega en Vercel y define `CRON_SECRET` en Production. El trabajo «Recordatorios Clínica WhatsApp» en [cron-job.org](https://console.cron-job.org/) llama cada hora al endpoint `GET /api/cron/reminders` con la cabecera personalizada `Authorization: Bearer <CRON_SECRET>`. Conserva el valor en la cabecera y fuera de la URL.

En condiciones normales, el recordatorio se procesa unas 23–24 horas antes de la cita. La búsqueda se amplía a 21 horas y 55 minutos para tolerar una ejecución omitida y pequeños retrasos. Supabase registra el aviso por cita y hora de inicio para evitar duplicados en las ejecuciones solapadas.

Después de reservar, el paciente puede aceptar o rechazar los recordatorios. También puede cambiar su preferencia desde «Recordatorios». Se envía el recordatorio de cita solo si el número asociado en Calendar tiene permiso guardado. Aplica la migración `reminder_consent_and_reception` antes de desplegar.

Recepción recibe las solicitudes de lista de espera y puede ofrecer un horario desde la ficha de la solicitud. Para recibir estas alertas fuera de la ventana de WhatsApp, solicita la plantilla con `node --env-file=.env.local scripts/meta-templates.mjs --waitlist-reception --submit`. Una vez aprobada, guarda `solicitud_lista_espera_recepcion` en `bot_settings.admin_waitlist_template` o como `WHATSAPP_ADMIN_WAITLIST_TEMPLATE`. Mientras tanto, las alertas pendientes salen al abrir el panel con la ventana vigente o en la siguiente revisión automática.

Los eventos creados por Benson guardan el teléfono de WhatsApp como propiedad privada `patientPhone`. Para enviar avisos sobre eventos creados manualmente, asocia esa misma propiedad al evento con el número validado. El bot omite eventos de día completo, cancelados o sin teléfono para los avisos.

## Administración de instalaciones

`/admin` es la consola privada del operador de Benson. Guarda el modo en el Supabase de cada clínica. Usa el mismo repositorio en todos los despliegues, con un proyecto Supabase, número de WhatsApp, Google Calendar y trabajo de cron-job.org por instalación.

| Modo | WhatsApp | Página pública `/clinica` | Recepción `/panel` |
| --- | --- | --- | --- |
| Solo Bot | Activo | — | — |
| Bot + Página | Activo | Activa | — |
| Completo | Activo | Activa | Activa |

1. Aplica la [migración de modos de instalación](supabase/migrations/20261129032023_clinic_installation_modes.sql) en el Supabase de cada clínica. La configuración inicial es **Solo Bot**. Cambia el modo desde `/admin` para habilitar sus rutas web.
2. En la instalación que alojará tu consola, configura `SUPABASE_PUBLISHABLE_KEY` y usa una cuenta de Supabase Auth con correo verificado. Desde un entorno de administración, asigna el acceso con `supabase.auth.admin.updateUserById(id, { app_metadata: { benson_operator: true } })`. El permiso de recepción es independiente. Para retirar el acceso de operador, cambia `benson_operator` a `false`.
3. Entra a `/admin`, elige una clínica y guarda el modo. Un cambio conserva el número, los datos y las citas. Los cambios de modo quedan en el historial de la base de la clínica.

La consola siempre incluye la clínica de su propia instalación. Para manejar otras desde la misma pantalla, configura en cada instalación remota un `BENSON_INSTALLATION_MANAGEMENT_TOKEN` exclusivo de 64 caracteres hexadecimales. Puedes generar cada valor con `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. En la instalación que aloja la consola, añade la URL HTTPS de cada clínica y su token correspondiente a `BENSON_MANAGED_INSTALLATIONS`, como se muestra en [.env.example](.env.example). Guarda ambos valores como secretos del servidor. La gestión remota solo lee o cambia el modo de la clínica y usa su token propio.

Antes de activar una clínica, verifica los tres modos en un entorno de prueba. Confirma que una cuenta de recepción no pueda cambiar el modo, que la página y el panel respondan según el modo guardado y que los cambios de una clínica se reflejen exclusivamente en esa instalación. El flujo de reserva desde la página requiere las variables de WhatsApp de la sección correspondiente.

## Panel web de Benson

El panel web reúne la operación diaria de recepción en `/panel` cuando la clínica tiene activo el modo **Completo**.

- **Agenda.** Consulta el mismo Google Calendar del bot. Permite buscar por WhatsApp, reservar, reagendar, corregir el contacto, registrar asistencia y cancelar con aviso opcional. «Aceptado por WhatsApp» y «Entregado» son estados distintos.
- **Lista de espera.** Consulta solicitudes e historial de ofertas, ofrece un hueco y retira solicitudes con confirmación.
- **Pendientes.** Crea y completa tareas, prográmales avisos o retíralas con confirmación.
- **Pacientes.** Busca contactos, corrige el nombre, consulta citas y visitas, y registra cargos y abonos en la misma cuenta que consulta el bot.
- **Bandeja de WhatsApp.** Revisa conversaciones, toma la atención, responde dentro de la ventana de WhatsApp y devuelve la conversación al asistente.
- **Configuración.** Edita la identidad operativa, el horario semanal, los bloqueos, los tratamientos y las preguntas frecuentes del bot.

Para recorrer el resumen con datos ficticios, inicia el proyecto con `npm.cmd run dev` y abre `http://localhost:3000/panel/demo`. Las operaciones del equipo requieren una cuenta de personal.

### Acceso del personal

El personal inicia sesión en `/panel` con una cuenta individual de Supabase Auth. Cada instalación usa el mismo proyecto Supabase que su bot y corresponde a una clínica.

1. Configura `SUPABASE_PUBLISHABLE_KEY` con la clave publicable del mismo proyecto que `NEXT_PUBLIC_SUPABASE_URL`.
2. Habilita el proveedor de correo y crea una cuenta con correo verificado para cada integrante desde la administración de Supabase Auth. Si el proyecto se dedica exclusivamente a Benson, deja desactivada la opción **Allow new users to sign up**. [Configuración de Supabase Auth](https://supabase.com/docs/guides/auth/general-configuration)
3. Con el SDK de Supabase en un entorno de administración, asigna el permiso con `supabase.auth.admin.updateUserById(id, { app_metadata: { benson_panel: 'staff' } })`. Para retirarlo, actualiza `benson_panel` a `null`. El panel verifica ese permiso al cargar cada página con datos de la clínica.

La sesión vence con el token de Supabase y se vuelve a iniciar con correo y contraseña.

Para dar acceso por invitación, registra en Supabase Auth la URL HTTPS exacta de `/panel/activar` de la instalación. Invita a la persona con esa URL de retorno y asígnale el permiso de personal. Al aceptar el correo, la persona elige su contraseña en esa página y después entra al editor del sitio.

Con el panel habilitado, una solicitud de atención queda en la bandeja aunque falle el aviso al administrador por WhatsApp. La bandeja muestra los mensajes registrados por Benson y el equipo. Meta puede aceptar una respuesta antes de entregarla al teléfono.

Para verificar la integración en un entorno de prueba, consulta en el panel una cita creada con Benson. Confirma la asistencia desde el WhatsApp de prueba y recarga la agenda. Revisa también que una solicitud de adelanto y un pendiente de recepción aparezcan en sus respectivas pantallas. Cierra sesión y comprueba que `/panel` vuelva a pedir acceso.

### Página pública de la clínica

`/clinica` presenta la marca, los servicios activos, el horario de atención, la dirección y el contacto configurados cuando la clínica está en **Bot + Página** o **Completo**. Puedes recorrer `/clinica/demo` con servicios y disponibilidad ficticios.

- En **Panel → Sitio web**, selecciona Olivo, Brisa o Atelier y publica el tema. El editor está disponible en los modos **Bot + Página** y **Completo** con una cuenta de personal autorizada. Aplica la migración `clinic_website_settings` en el entorno donde vayas a usar el editor.
- El editor admite una presentación de la clínica y su equipo, y hasta ocho secciones adicionales. Ordénalas, ocúltalas o colócalas antes de la reserva o después de la ubicación. Las secciones pueden incluir imagen y botón.
- Para mostrar el mapa, pega la URL de inserción de Google Maps. Agrega los enlaces de términos y cancelaciones si ya tienes esos documentos. El botón flotante abre el mismo WhatsApp de la clínica que atiende Benson.
- Usa las variables `CLINIC_PUBLIC_*` de [.env.example](.env.example) para personalizar nombre comercial, texto, imagen, logotipo, color, dirección, mapa y aviso de privacidad. El nombre de la clínica y los tratamientos pueden leerse de la misma configuración del bot. La imagen incluida es ilustrativa.
- Para activar la reserva en línea, configura `CLINIC_PUBLIC_WHATSAPP` con el número conectado a Benson y `CLINIC_WEB_BOOKING_SECRET` con un secreto exclusivo de al menos 32 bytes. La reserva muestra disponibilidad de Google Calendar y continúa por WhatsApp con un enlace válido durante 15 minutos. El paciente da su nombre y confirma los datos en el chat. El mismo flujo de Benson vuelve a comprobar la disponibilidad antes de guardar la cita y solicita el consentimiento para recordatorios.
- En un entorno de prueba, elige un horario en `/clinica`, envía el mensaje preparado desde un WhatsApp de paciente y confirma. Verifica que aparezca una sola cita en Google Calendar y en `/panel`. Comprueba también un horario que se ocupe antes de confirmar.

## Plantillas de utilidad de Meta

El token usado para administrarlas necesita `whatsapp_business_management` en la WABA correcta. El script consulta primero las plantillas existentes y evita volver a crearlas.

```powershell
node --env-file=.env.local scripts/meta-templates.mjs
node --env-file=.env.local scripts/meta-templates.mjs --submit
```

- `cita_recordatorio` y `cita_cancelada_clinica` usan `es_MX` y tres variables, en este orden: nombre, clínica y fecha/hora.
- Con `--handoff` también puedes solicitar `atencion_pendiente_clinica`, que avisa al equipo cuando su ventana de WhatsApp está cerrada y usa solo el nombre de la clínica.
- Una vez aprobadas, coloca sus nombres en `WHATSAPP_REMINDER_TEMPLATE`, `WHATSAPP_CANCELLATION_TEMPLATE` y, si se crea, `WHATSAPP_HANDOFF_TEMPLATE`. Despliega con esas variables.

Supabase registra el resultado de cada intento en `appointment_notices`. Una solicitud aceptada por Meta es distinta de una entrega, que se registra al recibir la confirmación por webhook. Los intentos con resultado incierto requieren cotejo en Meta antes de reenviar.

## Pendientes y recordatorios internos

Desde el número administrador, abre **Ayuda → Pendientes → Ver pendientes** o escribe **Pendientes**. El panel muestra los pendientes abiertos y sus avisos. Escribe «Pendiente #42» para ver el detalle o «Completar #42» para cerrarlo.

- Para crear con aviso, escribe «Anota pedir guantes y recuérdamelo mañana a las 9:00».
- Para uno existente, escribe «Recuérdame el pendiente #42 mañana a las 9:00».

Aplica la migración `clinic_task_reminders` antes de desplegar. Para solicitar la plantilla de utilidad sin enviar un mensaje de WhatsApp, ejecuta `node --env-file=.env.local scripts/meta-templates.mjs --clinic-tasks --submit`. Una vez aprobada, guarda `pendiente_clinica_recordatorio` en `bot_settings.task_reminder_template` para el registro `id = 1` y despliega. También se puede configurar desde `WHATSAPP_TASK_REMINDER_TEMPLATE` en Vercel, que tiene prioridad. La lista y el registro de horarios funcionan mientras la plantilla se revisa.

El cron existente de cron-job.org revisa los avisos cada hora. El mensaje se envía al número administrador y solo incluye el número de pendiente. El detalle queda disponible al abrir «Pendientes».

## Lista de espera y avisos de citas nuevas

Desde **Mis citas → Lista de espera → Pedir adelantar**, el paciente solicita un espacio anterior para la misma cita. Benson ofrece cada hueco al primer paciente elegible por orden de solicitud. La oferta vence después de 30 minutos o cuando empieza la cita, lo que ocurra primero. Si el paciente acepta, Benson verifica disponibilidad y mueve el evento existente. El cron retoma las ofertas vencidas y detecta cancelaciones o cambios de citas que ya observó en Calendar durante los próximos 14 días.

Las reservas nuevas hechas por pacientes generan un aviso a recepción. Si la cita es para el día en curso, el aviso indica **Para hoy**. Las reservas hechas por recepción se confirman en el propio chat de administración.

Aplica la migración `appointment_waitlist` antes de desplegar. Consulta las plantillas con `node --env-file=.env.local scripts/meta-templates.mjs --booking-alerts` y agrega `--submit` para solicitar aprobación. Una vez aprobadas, registra `cita_adelanto_lista_espera` en `bot_settings.waitlist_template` y `cita_nueva_recepcion` en `bot_settings.admin_booking_template`, ambas en el registro `id = 1`. Las variables de Vercel `WHATSAPP_WAITLIST_TEMPLATE` y `WHATSAPP_ADMIN_BOOKING_TEMPLATE` tienen prioridad. Mientras se revisan, Benson puede enviar estos avisos a destinatarios con una ventana de WhatsApp abierta.

## Horario de atención y CRM

Aplica la migración `clinic_admin_and_patient_balances` antes de desplegar. En **Ayuda → Configuración** se pueden cambiar los nombres y editar cada día de la semana. El horario inicial es lunes, martes, jueves y viernes de 13:00 a 17:00 en la zona de la clínica. Benson combina este horario con los eventos ocupados de Calendar antes de ofrecer o confirmar citas.

En **Ayuda → Pacientes · CRM** escribe «Buscar paciente» seguido de un nombre o número. Desde su ficha puedes ver citas y asistencia, escribirle dentro de la ventana de WhatsApp y registrar cargos o abonos en MXN con confirmación. El paciente consulta su propio saldo en **Mis deudas**.

## Verificación

```powershell
npm.cmd test
npm.cmd run typecheck
npm.cmd run build
```

Con números de prueba, escribe «Hola», completa el nombre, abre Tratamientos y Preguntas frecuentes, y envía una nota de voz. Desde el número administrador, escribe «Ayuda», revisa la agenda y responde citando el aviso de atención humana. Reserva una cita de prueba para mañana y comprueba el recordatorio, la cancelación con el botón y el aviso al paciente. Comprueba el estado del aviso en Supabase.

Desde «Agendar cita», una ficha de tratamiento o «Crear cita» en administración, Benson ofrece hasta dos horarios de Google Calendar. Después de elegir una hora, confirma el nombre completo y el motivo o tratamiento. Administración también captura el WhatsApp del paciente. Una confirmación corresponde a una sola versión de la reserva. El motivo breve se guarda en las notas de un evento privado en Calendar.

Desde **Mis citas**, abre la cita y elige **Confirmar asistencia** o **Cambiar horario**. También puedes responder citando el recordatorio de WhatsApp con «Confirmo» o «Cambiar horario». Al confirmar un cambio, Benson actualiza el mismo evento de Calendar. Si el horario se ocupó, conserva la cita actual. El nuevo horario queda pendiente de confirmación de asistencia. Recepción puede consultar el estado en **Ayuda → Agenda de hoy**.

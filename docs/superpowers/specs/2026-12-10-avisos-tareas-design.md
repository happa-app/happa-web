# Avisos de tareas por la mañana: diseño

## Para qué
Que a cada persona le llegue un push el día que le toca una tarea («Hoy te toca el baño») y, en las de «cualquier día», al empezar el plazo («Esta semana te toca la cocina») con recordatorios si aún no la ha hecho. Así nadie se olvida sin tener que abrir la app.

## Objetivos
- **Tareas de un día concreto:** el aviso sale ese día por la mañana. Si se queda sin hacer, al día siguiente llega un único aviso de atrasada («Se te quedó sin hacer el baño»).
- **Semanales de «cualquier día»:** el aviso sale el lunes (o el primer día de la tarea, si empieza a mitad de semana). Si sigue pendiente, recuerda el jueves y el domingo.
- **Mensuales de «cualquier día»:** el aviso sale el día 1. Si sigue pendiente, recuerda el día 15, 3 días antes del final y el último día.
- **Ajuste en Avisos:** debajo de «Tareas», cada persona elige «Avisos de lo que te toca»: **Todos** (aviso, recordatorios y atrasadas), **Solo el aviso** (el del día, la semana o el mes) o **Ninguno**. Empieza en «Todos». Los demás avisos de tareas siguen como están.

## Fuera de alcance
- Que cada uno elija la hora: con el cron gratis de Vercel solo hay una ejecución al día.
- Avisos de las tareas libres (sin persona asignada).
- Cambiar los avisos de tareas que ya existen (te la han pasado, no está hecha, visto bueno).

## Lo que haría que saliera mal
- Que sea pesado: avisos repetidos o un push por cada tarea cuando tienes varias.
- Avisar de algo ya hecho, a quien está fuera o a quien ya no vive en el hogar.

## Restricciones
- Vercel Hobby: el cron se ejecuta una vez al día y a cualquier minuto dentro de la hora elegida. Solo se ejecuta en producción, no en las versiones de prueba.
- Sin service_role: igual que `push_claim`, la función SQL se protege con el secreto de push (`PUSH_DISPATCH_SECRET`, que ya está en `private.secrets`).
- Los días de las tareas solo se crean al abrir la app, así que el proceso de la mañana tiene que crearlos antes (`chores_generate`).

## Enfoques considerados
- **A · Cron de Vercel → ruta de la app (elegido).** `vercel.json` llama cada mañana a `/api/cron/tareas`. La ruta comprueba `CRON_SECRET`, llama a la función SQL y envía los push con `dispatchPush`. Todo queda en el repo y se prueba en local con `curl`. Pega: llega a lo largo de esa hora.
- **B · pg_cron + pg_net.** Avisa a la hora exacta y no depende del hosting, pero hay que configurar a mano la BD oficial y cuesta más probarlo. Descartado por complejidad.
- Que solo la BD cree los avisos y se envíen cuando alguien abra la app: descartado, porque el push llegaría tarde o nunca.

## Cómo se hace
1. **Migración 32.**
   - Nuevos tipos de aviso: el aviso del plazo, el recordatorio y la atrasada (nombres al criterio de quien lo construya). Van en la categoría `chores`: si alguien apaga los push de Tareas, tampoco le llegan estos.
   - Nuevo ajuste por persona, `all | due | none`, con valor por defecto `all`, y su función para guardarlo (patrón de `set_notification_preference`).
   - Nueva función `chores_morning(p_secret)` (security definer). Para cada hogar activo con tareas: ejecuta `chores_generate`, calcula «hoy» con la zona horaria del hogar y busca las ocurrencias pendientes con persona asignada que tocan hoy (aviso, recordatorio o atrasada de ayer). Se salta a quien está de ausencia ese día y a quien ya no vive en el hogar. Crea los avisos con `dedupe_key` (ocurrencia + tipo + fecha), así que ejecutarla dos veces no repite nada.
2. **Ruta** `src/app/api/cron/tareas/route.ts` (GET, `force-dynamic`). Comprueba `Authorization: Bearer ${CRON_SECRET}`, llama al RPC y después a `dispatchPush`.
3. **`vercel.json`:** el cron `0 7 * * *` (UTC). En invierno llega entre las 8 y las 9; en verano, entre las 9 y las 10.
4. **Textos** (es/en) en `Notifications` y `notificationPhrase`, y el selector en `PreferencesForm`.
5. **Seed y tests:** probar con Ana, Bruno y Carla en local (`curl` a la ruta con el secreto). Tests de lógica pura si sale algo de cálculo de fechas en TS.
6. **Después:** añadir `CRON_SECRET` en las variables de Vercel y hacer `db push` antes del merge.

## Decisiones mías (para que las revises)
- **Un push por persona y hogar cada mañana**, con todo junto. Por ejemplo: «Hoy te toca: baño y basura · No te olvides: la cocina (esta semana)». Así no llegan varios si tienes varias tareas.
- **También en la campana** (decisión del usuario): el aviso de la mañana sale en el móvil y en la campana de la app (`in_app = true`). Con el nivel «Ninguno» no se crea el aviso.
- **La hora es las 7:00 UTC**, para que en verano no llegue después de las 10.
- **A los menores también les llega**, ya que las tareas también son suyas.

## Queda a criterio de quien lo construya
Los nombres de tipos y columnas, cómo se guarda el ajuste (columna o tabla), el texto exacto de cada aviso y adónde lleva al tocarlo (la pantalla de tareas del hogar).

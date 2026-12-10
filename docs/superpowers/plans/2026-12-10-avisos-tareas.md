# Avisos de tareas por la mañana: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cada mañana, un único aviso por persona y hogar (en la campana y en el móvil) con las tareas que le tocan hoy, esta semana o este mes, los recordatorios y las atrasadas de ayer. Cada persona elige en Avisos si quiere todo, solo el aviso o nada.

**Architecture:** El cron de Vercel llama a `GET /api/cron/tareas`. La ruta comprueba `CRON_SECRET`, llama al RPC `chores_morning` (protegido con el secreto de push, como `push_claim`), que crea los días que falten y los avisos, y luego ejecuta `dispatchPush`. Toda la lógica de qué toca va en SQL; en TS solo están los textos, la ruta y el ajuste.

**Tech Stack:** Postgres/Supabase (plpgsql), Next.js 16 route handler, next-intl, test runner de Node.

**Spec:** `docs/superpowers/specs/2026-12-10-avisos-tareas-design.md`

## Global Constraints
- Rama `avisos-tareas`, que sale de `main` actualizado. Nada de commits en `main`.
- Sin service_role: el RPC se llama con la clave anon y el secreto `PUSH_DISPATCH_SECRET` (`public.push_secret_ok`).
- Cron `0 7 * * *` (UTC) en `vercel.json`.
- Semanal de «cualquier día»: aviso en `due_on`; recordatorios el jueves y el domingo (isodow 4 y 7) si `today > due_on`. Mensual: aviso en `due_on`; recordatorios el día 15, `due_by - 3` y `due_by` si `today > due_on`. Atrasada: una sola vez, cuando `due_by = today - 1`.
- Solo ocurrencias con `status = 'pending'` y `assignee_id` no nulo. Sin aviso si la persona está de ausencia hoy (`chore_is_absent`) o ya no vive en el hogar (`household_has_resident`).
- Ajuste por persona `all | due | none` (por defecto `all`): `due` quita recordatorios y atrasadas; `none` no crea el aviso.
- `in_app = true`. El push respeta la categoría `chores` (ya lo hace `notify`).
- Textos en español e inglés con las mismas claves. Comentarios en español.
- Postgres no deja usar un valor nuevo de un enum en la misma transacción en que se añade, así que van dos migraciones: 32 (enum) y 33 (lo demás), como en las 28 y 29.

## Review Focus
1. **Ejecutar el cron dos veces el mismo día** (reintento de Vercel) → no se duplica el aviso. Lo asegura `dedupe_key = 'chores-morning:' || household || ':' || today`. Prueba en la Task 1, paso 4.
2. **Una persona con varias tareas en el mismo hogar** → un solo aviso con todas. Prueba en la Task 1, paso 4.
3. **Una tarea ya marcada (`done` o `review`)** → no sale ni en el aviso ni en los recordatorios. Prueba en la Task 1, paso 4.
4. **Un hogar donde nadie abre la app**, sin días creados para hoy → `chores_morning` llama a `chores_generate` antes de buscar. Prueba en la Task 1, paso 4 (borrando los días futuros antes).
5. **Petición sin el `Authorization` correcto** → 401 y no se crea nada. Prueba en la Task 3, paso 3.

---

### Task 1: Base de datos (migraciones 32 y 33)

**Files:**
- Create: `supabase/migrations/<ts>_avisos_tareas_tipo.sql` (migración 32)
- Create: `supabase/migrations/<ts>_avisos_tareas.sql` (migración 33)
- Modify: `src/types/database.types.ts` (a mano: el enum, la tabla y las funciones nuevas; la CLI v3 cambia el formato)
- Test: `/tmp/claude-1000/s/797199662627/scratchpad/avisos-tareas.sql` (comprobaciones con psql en la BD local, fuera del repo)

**Interfaces:**
- Produces:
  - Valor del enum `notification_type`: `'chore_digest'` (categoría `chores` gracias al `else` de `notification_category_of`).
  - `create type public.chore_reminder_level as enum ('all', 'due', 'none')`.
  - Tabla `public.chore_reminder_settings (user_id uuid pk → profiles on delete cascade, level chore_reminder_level not null default 'all')`. RLS: cada uno ve la suya; sin escritura directa. Sin fila = `'all'`.
  - `public.set_chore_reminder_level(p_level public.chore_reminder_level) returns void` (para `authenticated`).
  - `public.chore_morning_kind(p_frequency chore_frequency, p_anytime boolean, p_due_on date, p_due_by date, p_today date) returns text`, `immutable`. Devuelve `'due' | 'remind' | 'overdue' | null`.
  - `public.chores_morning(p_secret text, p_today date default null) returns integer` (avisos creados). `p_today` solo sirve para probar; si es null, usa el «hoy» de cada hogar. Se puede ejecutar con `anon` y `authenticated`.
  - Datos del aviso (`data` jsonb), arrays de títulos: `today`, `week`, `month` (aviso), `remind_week`, `remind_month` (recordatorio), `overdue`. Los vacíos se omiten.
  - `url`: `'/hogar/' || household_id || '/tareas'`. `ref_id`: el `household_id`. `actor`: null.

- [ ] **Step 1: Crear la rama y las dos migraciones vacías**
  `git checkout main && git pull && git checkout -b avisos-tareas`, y luego `npx supabase migration new avisos_tareas_tipo` y `npx supabase migration new avisos_tareas`.

- [ ] **Step 2: Escribir las comprobaciones (deben fallar)** en el archivo del scratchpad. Cada una es un `select` que devuelve `ok`/`FALLA`:
  - `chore_morning_kind('daily', false, d, d, d) = 'due'`; con `p_today = d + 1` → `'overdue'`; con `d + 2` → null.
  - Semanal anytime con `due_on` = lunes 2026-12-07 y `due_by` = 2026-12-13: lunes → `'due'`; martes → null; jueves 10 → `'remind'`; domingo 13 → `'remind'`; lunes 14 → `'overdue'`.
  - Semanal anytime que empieza el jueves 10 (`due_on` = 10): jueves → `'due'` (no `'remind'`).
  - Mensual anytime 2026-12-01..31: día 1 → `'due'`; 15 → `'remind'`; 28 → `'remind'`; 31 → `'remind'`; 20 → null. Febrero 2027 (01..28): 25 → `'remind'`.
  - Con el seed: `select public.chores_morning('<secreto local>', current_date)` dos veces → la segunda devuelve 0 y hay un solo aviso `chore_digest` por persona y hogar.
  - Con una tarea de Ana marcada como hecha, su título no aparece en el `data` del aviso.
  - Tras `delete from chore_occurrences where due_on >= current_date and status = 'pending'` y `update chores set generated_until = null`, `chores_morning` vuelve a crear los avisos de hoy.
  - Ajuste `'due'` → el aviso no lleva `remind_*` ni `overdue`. Ajuste `'none'` → no hay aviso.
  - `chores_morning('mal')` → error `Not allowed`.
  - Con alguien de ausencia hoy, sus tareas de hoy no generan aviso.

- [ ] **Step 3: Implementar.** Migración 32: solo `alter type public.notification_type add value if not exists 'chore_digest';`, con la cabecera de la 28. Migración 33: tipo, tabla, RLS, `set_chore_reminder_level`, `chore_morning_kind` y `chores_morning`, con los grants (revocar a `public` y dar a quien toque, como en la migración 14). `chores_morning` hace esto:
  1. `push_secret_ok`; si no, `raise exception 'Not allowed'`.
  2. Para cada hogar no archivado con tareas activas: `chores_generate(h.id)` y `v_today := coalesce(p_today, (now() at time zone h.timezone)::date)`.
  3. Agrupa por `assignee_id` las ocurrencias `pending` del hogar con `due_on <= v_today and due_by >= v_today - 1`, calcula `chore_morning_kind`, quita las null, filtra por el ajuste de la persona, la residencia y la ausencia, y reparte los títulos en los arrays según tipo y periodicidad.
  4. `notify(user, household, 'chore_digest', null, household, data, url, 'chores-morning:' || household || ':' || v_today, true)`. Cuenta los ids no nulos.

- [ ] **Step 4: Comprobar.** `npx supabase db reset` y después `psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f <scratchpad>/avisos-tareas.sql`. Todas las filas deben dar `ok`. Para sacar el secreto local: `select value from private.secrets where name = 'push_dispatch'` (comprobar el nombre en la migración 14).

- [ ] **Step 5: Tipos.** Añadir a mano en `database.types.ts` el valor del enum, `chore_reminder_level`, la tabla y las 3 funciones. Comprobar `npx tsc --noEmit` (o el build en la Task 4).

- [ ] **Step 6: Commit** `tareas: avisos de la mañana en la base de datos (migraciones 32 y 33)`.

### Task 2: Texto del aviso

**Files:**
- Modify: `src/features/notifications/types.ts` (añadir `"chore_digest"` a `NOTIFICATION_TYPES` y a `NotificationData` los 6 arrays `string[]` opcionales)
- Modify: `src/features/notifications/text.ts` (nuevo `case "chore_digest"`)
- Modify: `messages/es.json`, `messages/en.json` (`Notifications.types.chore_digest`)
- Test: `src/features/notifications/text.test.ts` (nuevo)

**Interfaces:**
- Consumes: los nombres del `data` de la Task 1.
- Produces: `notificationPhrase` devuelve `{ key: "types.chore_digest", values }` con `today`, `week`, `month`, `remindWeek`, `remindMonth` y `overdue` ya formateados (cada título entre «», unidos con `Intl.ListFormat` de conjunción, o `""`) y `hasToday`, `hasWeek`, `hasMonth`, `hasRemindWeek`, `hasRemindMonth` y `hasOverdue` (`"true"`/`"false"`, el patrón de `expense_rejected`).

- [ ] **Step 1: Test que falla.** `text.test.ts` con `node:test` y `assert`:
  - `data = { today: ["Baño", "Basura"] }`, `"es"` → `values.today === "«Baño» y «Basura»"`, `values.hasToday === "true"`, `values.hasWeek === "false"`.
  - `data = { remind_week: ["Cocina"], overdue: ["Baño"] }` → `values.remindWeek === "«Cocina»"`, `values.overdue === "«Baño»"`.
  - `"en"` con dos títulos → `"«Baño» and «Basura»"`.
  - Pasando el mensaje de `es.json` por `createTranslator` de next-intl con `{ today: ["Baño"], remind_week: ["Cocina"] }` → `"Hoy te toca «Baño». No te olvides: esta semana te toca «Cocina»."`

- [ ] **Step 2: `npm test`.** Esperado: FAIL.

- [ ] **Step 3: Implementar** el `case` y los mensajes. Es una frase por grupo, cada una con su `select`, unidas por un espacio. Textos en español:
  - Hoy: `Hoy te toca {today}.`
  - Semana: `Esta semana te toca {week}.`
  - Mes: `Este mes te toca {month}.`
  - Recordatorio semanal: `No te olvides: esta semana te toca {remindWeek}.`
  - Recordatorio mensual: `No te olvides: este mes te toca {remindMonth}.`
  - Atrasada: `Se te quedó sin hacer {overdue}.`

  En inglés: `Today it's your turn for {today}.` · `This week it's your turn for {week}.` · `This month it's your turn for {month}.` · `Don't forget: this week it's your turn for {remindWeek}.` · `Don't forget: this month it's your turn for {remindMonth}.` · `You didn't get to {overdue}.`

- [ ] **Step 4: `npm test`.** Esperado: PASS.

- [ ] **Step 5: Commit** `avisos: texto del aviso de tareas de la mañana`.

### Task 3: Ruta del cron

**Files:**
- Create: `src/app/api/cron/tareas/route.ts`
- Modify: `vercel.json` (`"crons": [{ "path": "/api/cron/tareas", "schedule": "0 7 * * *" }]`)
- Modify: `src/lib/push/config.ts` (comentario de variables: añadir `CRON_SECRET`)

**Interfaces:**
- Consumes: `chores_morning(p_secret)` (Task 1), `dispatchPush()` y `getPushConfig()` (ya existen).
- Produces: `GET /api/cron/tareas` → 200 `{ ok: true, created, sent, failed, gone }`, 401 si falta o no coincide `Authorization: Bearer ${CRON_SECRET}` (o si `CRON_SECRET` está vacío), y 503 si `getPushConfig()` es null.

- [ ] **Step 1: Implementar.** `export const dynamic = "force-dynamic"`. Comparar el secreto con `timingSafeEqual` de `node:crypto`, comprobando antes las longitudes. Cliente anon igual que en `dispatch.ts`. Si el RPC da error, `console.error` y 500.
- [ ] **Step 2: Lint y build** con el subagente `test-runner` (`npm run lint`, `npm run build`), que devuelve solo los fallos.
- [ ] **Step 3: Probar en local** con `npm run dev`. `CRON_SECRET` lo pone el usuario en `.env.local`, porque Claude no puede leerlo:
  - `curl -i localhost:3000/api/cron/tareas` → 401.
  - Con `-H "Authorization: Bearer <secreto>"` → 200 con `created > 0` la primera vez y `created: 0` la segunda.
- [ ] **Step 4: Commit** `tareas: cron de Vercel que manda los avisos de la mañana`.

### Task 4: Ajuste en Avisos

**Files:**
- Modify: `src/features/notifications/types.ts` (`CHORE_REMINDER_LEVELS = ["all", "due", "none"] as const`, `ChoreReminderLevel`)
- Modify: `src/features/notifications/queries.ts` (`getChoreReminderLevel(): Promise<ChoreReminderLevel>`, sin fila → `"all"`)
- Modify: `src/features/notifications/actions.ts` (`savePreferences` también llama a `set_chore_reminder_level` con `formData.get("choreReminders")` validado con zod `z.enum(CHORE_REMINDER_LEVELS)`)
- Modify: `src/features/notifications/components/PreferencesForm.tsx` (nueva prop `choreReminders`)
- Modify: la página de ajustes de avisos que pinta `PreferencesForm` (localizarla con `grep -rn PreferencesForm src/app`)
- Modify: `messages/es.json`, `messages/en.json` (`Notifications.settings.choreReminders*`)
- Modify: `src/features/notifications/components/Notifications.module.css`, si hace falta

**Interfaces:**
- Consumes: `set_chore_reminder_level` y `chore_reminder_settings` (Task 1).

- [ ] **Step 1: Implementar.** Bajo la lista de interruptores va un bloque propio, porque vale también para la campana y no solo para el móvil:
  - Título: «Avisos de lo que te toca».
  - Pista corta: «Cada mañana, en la app y en el móvil.».
  - Tres opciones de radio (`name="choreReminders"`): «Todos» (aviso, recordatorios y atrasadas), «Solo el aviso» (el del día, la semana o el mes) y «Ninguno».

  Colores solo con las variables de `tokens.css`. Al cambiar, marca `edited` igual que los interruptores.
- [ ] **Step 2: Lint y build** con `test-runner`.
- [ ] **Step 3: Probar en el navegador** (`npm run dev`, entrando como ana@happa.test): elegir «Solo el aviso» → Guardar → recargar → sigue marcado. Después, `curl` al cron (con `p_today` no se puede desde la ruta; borrar antes el aviso de hoy en psql) → el aviso no lleva recordatorios.
- [ ] **Step 4: Commit** `avisos: elegir cuántos avisos de tareas te llegan`.

### Task 5: Seed, documentación y revisión

**Files:**
- Modify: `supabase/seed.sql`, solo si hace falta un caso para probar (por ejemplo, una tarea semanal de «cualquier día» asignada a Bruno sin hacer).
- Modify: `.claude/CLAUDE.md`:
  - «Estado actual»: 33 migraciones; la 32 y la 33 añaden los avisos de tareas de la mañana.
  - «Notificaciones push»: el cron de Vercel `/api/cron/tareas` con `CRON_SECRET`, que solo se ejecuta en producción.
  - Funcionalidades → Tareas: avisos de la mañana y el ajuste de tres niveles.

- [ ] **Step 1:** Actualizar el seed y CLAUDE.md. `npx supabase db reset` sin errores y el archivo del scratchpad de nuevo todo `ok`.
- [ ] **Step 2:** `npm test`, `npm run lint` y `npm run build` con `test-runner`.
- [ ] **Step 3:** Subagente `code-reviewer` sobre la rama.
- [ ] **Step 4: Commit** `tareas: documentación de los avisos de la mañana`.
- [ ] **Step 5: Antes del merge (con el OK del usuario):**
  - Añadir `CRON_SECRET` en las variables de Vercel. Se puede generar con `openssl rand -hex 32`.
  - `npx supabase db push --remote --dry-run`, y después sin `--dry-run`.
  - Abrir el PR.

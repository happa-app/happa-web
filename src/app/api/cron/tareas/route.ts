// GET /api/cron/tareas: los avisos de tareas de cada mañana («Hoy te toca…», recordatorios y atrasadas).
// La llama el cron de Vercel (vercel.json) una vez al día, solo en producción. Vercel manda la cabecera
// "Authorization: Bearer <CRON_SECRET>"; sin ella no se hace nada.
//
// 1. La base de datos crea los días de las tareas que falten y los avisos (chores_morning, migración 33).
//    Se protege con el mismo secreto que el envío de push, así que basta la clave pública (anon).
// 2. Se envían al móvil los avisos pendientes, igual que después de cualquier acción.
import { timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import { dispatchPush } from "@/lib/push/dispatch";

// Que se ejecute en cada llamada (sin caché)
export const dynamic = "force-dynamic";

// ¿Trae la cabecera el secreto del cron? (comparación en tiempo constante)
function isCronRequest(request: Request): boolean {
  const secret = process.env.CRON_SECRET ?? "";
  if (secret.length === 0) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const received = Buffer.from(request.headers.get("authorization") ?? "");
  return received.length === expected.length && timingSafeEqual(received, expected);
}

export async function GET(request: Request) {
  if (!isCronRequest(request)) return Response.json({ ok: false }, { status: 401 });

  // Para crear los avisos basta el secreto; sin el resto de claves de push se ven solo en la campana
  // (dispatchPush no envía nada si faltan)
  const secret = process.env.PUSH_DISPATCH_SECRET ?? "";
  if (!secret) return Response.json({ ok: false, reason: "push secret not configured" }, { status: 503 });

  const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: created, error } = await supabase.rpc("chores_morning", { p_secret: secret });
  if (error) {
    console.error("[cron tareas] no se pudieron crear los avisos:", error.message);
    return Response.json({ ok: false }, { status: 500 });
  }

  const result = await dispatchPush();
  return Response.json({ ok: true, created, ...result });
}

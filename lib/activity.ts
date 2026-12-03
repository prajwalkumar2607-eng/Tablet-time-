import "server-only";
import { getDatabase } from "@/lib/database";
import type { CareAccess } from "@/lib/care-access";
import type { Locale } from "@/lib/i18n";

export type ActivityCursor = { id: string; created_at: string };
export type ActivityItem = {
  id: string; event_type: string; scope: string; actor: string; created_at: string;
  medicine_name: string; appointment_title: string; delta: number | null; sharing_scope: string; allowed: boolean | null;
};

export async function loadActivityPage(ownerId: string, access: CareAccess, locale: Locale, cursor?: ActivityCursor) {
  const sql = getDatabase();
  if (!sql) throw new Error("Database unavailable");
  const canSeeSchedule = access.role === "owner" || access.scopes.has("schedule");
  const canSeeConfirmations = access.role === "owner" || access.scopes.has("confirmations");
  const canSeeStock = access.role === "owner" || access.scopes.has("stock");
  const canSeeAppointments = access.role === "owner" || access.scopes.has("appointments");
  const canSeeRecords = access.role === "owner" || access.scopes.has("records");
  const rows = await sql`SELECT event.id::text AS id, event.event_type, event.scope,
      COALESCE(NULLIF(actor.name, ''), actor.email, ${locale === "hi" ? "देखभाल टीम" : "Care team"}) AS actor,
      event.created_at::text AS created_at, event.metadata->>'medicine_name' AS medicine_name,
      event.metadata->>'appointment_title' AS appointment_title,
      CASE WHEN scale.applied_at IS NOT NULL AND event.created_at >= scale.applied_at
        THEN NULLIF(event.metadata->>'delta', '')::numeric / 1000.0
        ELSE NULLIF(event.metadata->>'delta', '')::numeric END AS delta,
      event.metadata->>'sharing_scope' AS sharing_scope,
      NULLIF(event.metadata->>'allowed', '')::boolean AS allowed
    FROM public.care_activity_events event
    LEFT JOIN public.stock_quantity_scale_migrations scale ON scale.version = 1
    LEFT JOIN neon_auth."user" actor ON actor.id = event.actor_user_id
    WHERE event.patient_user_id = ${ownerId}::uuid AND event.household_profile_id=${access.profileId}::uuid AND (
      ${access.role === "owner"} OR
      (event.scope = 'schedule' AND ${canSeeSchedule}) OR
      (event.scope = 'confirmations' AND ${canSeeConfirmations}) OR
      (event.scope = 'stock' AND ${canSeeStock}) OR
      (event.scope = 'appointments' AND ${canSeeAppointments}) OR
      (event.scope = 'records' AND ${canSeeRecords})
    ) AND (event.created_at, event.id) < (${cursor?.created_at || "9999-12-31T23:59:59.999Z"}::timestamptz, ${cursor?.id || "ffffffff-ffff-ffff-ffff-ffffffffffff"}::uuid)
    ORDER BY event.created_at DESC, event.id DESC LIMIT 101`;
  const values = rows as unknown as Array<Record<string, unknown>>;
  const hasMore = values.length > 100;
  const events: ActivityItem[] = values.slice(0, 100).map((row) => ({
    id: String(row.id), event_type: String(row.event_type), scope: String(row.scope), actor: String(row.actor), created_at: String(row.created_at),
    medicine_name: canSeeSchedule ? String(row.medicine_name || "") : "", appointment_title: String(row.appointment_title || ""),
    delta: row.delta === null || row.delta === undefined ? null : Number(row.delta), sharing_scope: String(row.sharing_scope || ""),
    allowed: row.allowed === null || row.allowed === undefined ? null : Boolean(row.allowed),
  }));
  return { events, hasMore };
}

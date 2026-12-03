import { timingSafeEqual } from "node:crypto";
import webpush from "web-push";
import { getDatabase } from "@/lib/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function authorized(request: Request) {
  const expected = process.env.CRON_SECRET || "";
  const provided = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") || "";
  if (!expected || expected.length < 32 || provided.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
}

export async function POST(request: Request) {
  if (!authorized(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) return Response.json({ error: "Push sender is not configured" }, { status: 503 });
  const sql = getDatabase();
  if (!sql) return Response.json({ error: "Database unavailable" }, { status: 503 });
  webpush.setVapidDetails(subject, publicKey, privateKey);
  const candidates = await sql`SELECT d.id::text AS dose_id, d.household_profile_id::text AS household_profile_id, s.id::text AS subscription_id, s.endpoint, s.p256dh, s.auth
    FROM public.dose_events d
    JOIN public.medication_reminder_preferences p ON p.patient_user_id = d.user_id AND p.household_profile_id=d.household_profile_id AND p.enabled = true
    JOIN public.household_profiles profile ON profile.id = d.household_profile_id
    JOIN public.push_subscriptions s ON s.patient_user_id = d.user_id AND s.household_profile_id=d.household_profile_id
    WHERE d.status = 'pending'
      AND extract(epoch FROM ((d.scheduled_date + d.scheduled_time) AT TIME ZONE profile.time_zone)) - (p.lead_minutes * 60)
        BETWEEN extract(epoch FROM now()) - 60 AND extract(epoch FROM now()) + 60
    ORDER BY d.scheduled_date, d.scheduled_time LIMIT 500`;

  let sent = 0; let stale = 0;
  for (const row of candidates) {
    const claimed = await sql`INSERT INTO public.push_reminder_deliveries (dose_event_id, household_profile_id, subscription_id)
      VALUES (${row.dose_id}::uuid, ${row.household_profile_id}::uuid, ${row.subscription_id}::uuid) ON CONFLICT DO NOTHING RETURNING dose_event_id`;
    if (!claimed.length) continue;
    try {
      await webpush.sendNotification({ endpoint: String(row.endpoint), keys: { p256dh: String(row.p256dh), auth: String(row.auth) } }, JSON.stringify({
        title: "Tablet Time reminder",
        body: "One or more medicine reminders are due. Open Tablet Time and choose a person.",
        tag: "tablet-time-family-dose-reminder",
      }), { TTL: 3600, urgency: "normal" });
      sent += 1;
    } catch (error: unknown) {
      const status = typeof error === "object" && error && "statusCode" in error ? Number(error.statusCode) : 0;
      if (status === 404 || status === 410) {
        await sql`DELETE FROM public.push_subscriptions WHERE id = ${row.subscription_id}::uuid`;
        stale += 1;
      } else {
        await sql`DELETE FROM public.push_reminder_deliveries WHERE dose_event_id = ${row.dose_id}::uuid AND subscription_id = ${row.subscription_id}::uuid`;
      }
    }
  }
  const expiryCandidates = await sql`SELECT b.id::text AS batch_id,b.expiry_date::text AS expiry_date,
      h.id::text AS household_profile_id,s.id::text AS subscription_id,s.endpoint,s.p256dh,s.auth,
      CASE WHEN b.expiry_date=timezone(h.time_zone,now())::date THEN 'expiry_today'
        WHEN b.expiry_date=timezone(h.time_zone,now())::date+7 THEN 'expiry_7'
        WHEN b.expiry_date=timezone(h.time_zone,now())::date+30 THEN 'expiry_30' END AS delivery_kind
    FROM public.medicine_stock_batches b
    JOIN public.household_profiles h ON h.id=b.household_profile_id
    JOIN public.medication_reminder_preferences p ON p.patient_user_id=b.user_id AND p.household_profile_id=b.household_profile_id AND p.enabled=true
    JOIN public.push_subscriptions s ON s.patient_user_id=b.user_id AND s.household_profile_id=b.household_profile_id
    WHERE b.quantity_remaining>0 AND b.expiry_date IN (timezone(h.time_zone,now())::date,timezone(h.time_zone,now())::date+7,timezone(h.time_zone,now())::date+30)
    LIMIT 500`;
  for (const row of expiryCandidates) {
    const kind=String(row.delivery_kind);
    const claimed=await sql`INSERT INTO public.expiry_push_deliveries(stock_batch_id,subscription_id,delivery_kind)
      VALUES(${row.batch_id}::uuid,${row.subscription_id}::uuid,${kind}) ON CONFLICT DO NOTHING RETURNING stock_batch_id`;
    if (!claimed.length) continue;
    const body=kind==="expiry_today" ? "A medicine pack reaches its marked expiry date today. Check the package." : `A medicine pack reaches its marked expiry date in ${kind==="expiry_7"?"7":"30"} days. Check the package.`;
    try {
      await webpush.sendNotification({endpoint:String(row.endpoint),keys:{p256dh:String(row.p256dh),auth:String(row.auth)}},JSON.stringify({title:"Tablet Time pack reminder",body,tag:`tablet-time-expiry-${row.batch_id}`}),{TTL:86400,urgency:"normal"});
      sent+=1;
    } catch(error:unknown) {
      const status=typeof error==="object"&&error&&"statusCode" in error?Number(error.statusCode):0;
      if(status===404||status===410){await sql`DELETE FROM public.push_subscriptions WHERE id=${row.subscription_id}::uuid`;stale+=1;}
      else await sql`DELETE FROM public.expiry_push_deliveries WHERE stock_batch_id=${row.batch_id}::uuid AND subscription_id=${row.subscription_id}::uuid AND delivery_kind=${kind}`;
    }
  }
  return Response.json({ sent, stale, checked: candidates.length + expiryCandidates.length });
}

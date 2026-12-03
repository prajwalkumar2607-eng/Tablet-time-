import { timingSafeEqual } from "node:crypto";
import { getDatabase } from "@/lib/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function authorized(request: Request) {
  const expected = process.env.CRON_SECRET || "";
  const provided = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") || "";
  return expected.length >= 32 && provided.length === expected.length && timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
}

async function sendEmail(to: string, subject: string, body: string) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!key || !from) throw new Error("Email sender is not configured");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [to], subject, text: body }),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Email provider returned ${response.status}`);
}

export async function POST(request: Request) {
  if (!authorized(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM) return Response.json({ error: "Email sender is not configured" }, { status: 503 });
  const sql = getDatabase();
  if (!sql) return Response.json({ error: "Database unavailable" }, { status: 503 });

  let sent = 0;
  let failed = 0;
  const doses = await sql`SELECT d.id::text AS dose_id,d.household_profile_id::text AS profile_id,p.email_address,
      extract(epoch FROM ((d.scheduled_date+d.scheduled_time) AT TIME ZONE h.time_zone)) AS due_epoch,
      coalesce(r.lead_minutes,0)::int AS lead_minutes
    FROM public.dose_events d
    JOIN public.household_profiles h ON h.id=d.household_profile_id
    JOIN public.reminder_email_preferences p ON p.patient_user_id=d.user_id AND p.household_profile_id=d.household_profile_id AND p.dose_emails=true
    LEFT JOIN public.medication_reminder_preferences r ON r.patient_user_id=d.user_id AND r.household_profile_id=d.household_profile_id
    WHERE d.status='pending' AND extract(epoch FROM ((d.scheduled_date+d.scheduled_time) AT TIME ZONE h.time_zone))-(coalesce(r.lead_minutes,0)*60)
      BETWEEN extract(epoch FROM now())-60 AND extract(epoch FROM now())+60
    ORDER BY d.scheduled_date,d.scheduled_time LIMIT 500`;

  for (const dose of doses) {
    const claimed = await sql`INSERT INTO public.reminder_email_deliveries(patient_user_id,household_profile_id,dose_event_id,delivery_kind,email_address)
      SELECT d.user_id,d.household_profile_id,d.id,'dose',${dose.email_address} FROM public.dose_events d WHERE d.id=${dose.dose_id}::uuid
      ON CONFLICT DO NOTHING RETURNING id::text`;
    if (!claimed.length) continue;
    try {
      await sendEmail(String(dose.email_address), "Tablet Time dose reminder", "A medicine reminder is due. Open Tablet Time and choose the correct person. This message does not confirm that medicine was taken.");
      sent += 1;
    } catch {
      await sql`DELETE FROM public.reminder_email_deliveries WHERE id=${claimed[0].id}::uuid`;
      failed += 1;
    }
  }

  const expiry = await sql`SELECT b.id::text AS batch_id,b.expiry_date::text AS expiry_date,p.email_address,h.time_zone,
      CASE WHEN b.expiry_date=timezone(h.time_zone,now())::date THEN 'expiry_today'
        WHEN b.expiry_date=timezone(h.time_zone,now())::date+7 THEN 'expiry_7'
        WHEN b.expiry_date=timezone(h.time_zone,now())::date+30 THEN 'expiry_30' END AS delivery_kind
    FROM public.medicine_stock_batches b
    JOIN public.household_profiles h ON h.id=b.household_profile_id
    JOIN public.reminder_email_preferences p ON p.patient_user_id=b.user_id AND p.household_profile_id=b.household_profile_id AND p.expiry_emails=true
    WHERE b.quantity_remaining>0 AND b.expiry_date IN (timezone(h.time_zone,now())::date,timezone(h.time_zone,now())::date+7,timezone(h.time_zone,now())::date+30)
    LIMIT 500`;

  for (const pack of expiry) {
    const kind = String(pack.delivery_kind);
    const claimed = await sql`INSERT INTO public.reminder_email_deliveries(patient_user_id,household_profile_id,stock_batch_id,delivery_kind,email_address)
      SELECT b.user_id,b.household_profile_id,b.id,${kind},${pack.email_address} FROM public.medicine_stock_batches b WHERE b.id=${pack.batch_id}::uuid
      ON CONFLICT DO NOTHING RETURNING id::text`;
    if (!claimed.length) continue;
    const copy = kind === "expiry_today" ? "A medicine pack reaches its marked expiry date today. Check the package before use." : `A medicine pack reaches its marked expiry date in ${kind === "expiry_7" ? "7" : "30"} days. Check the package and ask your pharmacist or care team if you need help.`;
    try {
      await sendEmail(String(pack.email_address), "Tablet Time medicine pack date reminder", `${copy}\n\nTablet Time does not decide whether a medicine is safe to use. This reminder is based on the date entered from the package.`);
      sent += 1;
    } catch {
      await sql`DELETE FROM public.reminder_email_deliveries WHERE id=${claimed[0].id}::uuid`;
      failed += 1;
    }
  }
  return Response.json({ sent, failed, checked: doses.length + expiry.length });
}

"use server";

import { auth } from "@/lib/auth/server";
import { getDatabase } from "@/lib/database";
import { getCareAccess } from "@/lib/care-access";
import { revalidatePath } from "next/cache";

export type CareActionState = { error?: string; success?: string } | null;
const isQuantity = (value: number, min: number, max: number) => Number.isFinite(value) && value >= min && value <= max && Math.abs(value * 1000 - Math.round(value * 1000)) < 1e-7;

export async function saveReminderPreference(formData: FormData): Promise<{ enabled: boolean; leadMinutes: number }> {
  const { data } = await auth.getSession();
  if (!data?.user) throw new Error("Sign in to change reminder settings.");
  const access = await getCareAccess();
  if (!access || (access.role !== "owner" && access.role !== "patient")) throw new Error("Only the patient can change reminder settings.");
  const enabled = String(formData.get("enabled")) === "true";
  const lead = Number(formData.get("leadMinutes"));
  if (![0, 5, 10, 15, 30].includes(lead)) throw new Error("Choose a valid reminder time.");
  const sql = getDatabase();
  if (!sql) throw new Error("Database setup is not complete.");
  await sql`INSERT INTO public.medication_reminder_preferences (patient_user_id, household_profile_id, enabled, lead_minutes)
    VALUES (${access.ownerId}::uuid, ${access.profileId}::uuid, ${enabled}, ${lead}) ON CONFLICT (patient_user_id, household_profile_id)
    DO UPDATE SET enabled = EXCLUDED.enabled, lead_minutes = EXCLUDED.lead_minutes, updated_at = now()`;
  return { enabled, leadMinutes: lead };
}

export async function saveReminderEmailPreference(formData: FormData): Promise<void> {
  const { data } = await auth.getSession();
  if (!data?.user?.email) throw new Error("Sign in with an email address to manage email reminders.");
  const access = await getCareAccess();
  if (!access || (access.role !== "owner" && access.role !== "patient")) throw new Error("Only the patient can manage reminder emails.");
  const doseEmails = String(formData.get("doseEmails")) === "true";
  const expiryEmails = String(formData.get("expiryEmails")) === "true";
  const sql = getDatabase();
  if (!sql) throw new Error("Reminder settings are not available right now.");
  await sql`INSERT INTO public.reminder_email_preferences(patient_user_id,household_profile_id,email_address,dose_emails,expiry_emails)
    VALUES(${access.ownerId}::uuid,${access.profileId}::uuid,${data.user.email},${doseEmails},${expiryEmails})
    ON CONFLICT(patient_user_id,household_profile_id) DO UPDATE SET email_address=EXCLUDED.email_address,dose_emails=EXCLUDED.dose_emails,expiry_emails=EXCLUDED.expiry_emails,updated_at=now()`;
}

export async function savePushSubscription(subscription: { endpoint: string; keys?: { p256dh?: string; auth?: string } }): Promise<void> {
  const { data } = await auth.getSession();
  if (!data?.user) throw new Error("Sign in to enable device reminders.");
  const access = await getCareAccess();
  if (!access || (access.role !== "owner" && access.role !== "patient")) throw new Error("Only the patient can manage device reminders.");
  const endpoint = String(subscription?.endpoint || "");
  const p256dh = String(subscription?.keys?.p256dh || "");
  const authKey = String(subscription?.keys?.auth || "");
  if (endpoint.length > 2048 || !endpoint.startsWith("https://") || p256dh.length > 256 || authKey.length > 256 || !p256dh || !authKey) throw new Error("The browser returned an invalid push subscription.");
  const sql = getDatabase();
  if (!sql) throw new Error("Database setup is not complete.");
  await sql`INSERT INTO public.push_subscriptions (patient_user_id, household_profile_id, subscriber_user_id, endpoint, p256dh, auth)
    VALUES (${access.ownerId}::uuid, ${access.profileId}::uuid, ${data.user.id}::uuid, ${endpoint}, ${p256dh}, ${authKey})
    ON CONFLICT (endpoint, household_profile_id) DO UPDATE SET patient_user_id = EXCLUDED.patient_user_id, subscriber_user_id=EXCLUDED.subscriber_user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, last_seen_at = now()`;
  await sql`INSERT INTO public.medication_reminder_preferences(patient_user_id, household_profile_id, enabled, lead_minutes)
    VALUES (${access.ownerId}::uuid, ${access.profileId}::uuid, true, 0)
    ON CONFLICT (patient_user_id, household_profile_id) DO UPDATE SET enabled=true, updated_at=now()`;
}

export async function removePushSubscription(endpoint: string): Promise<{ keepDeviceSubscription: boolean }> {
  const { data } = await auth.getSession();
  if (!data?.user) return { keepDeviceSubscription: true };
  const access = await getCareAccess();
  if (!access || (access.role !== "owner" && access.role !== "patient") || !endpoint.startsWith("https://") || endpoint.length > 2048) return { keepDeviceSubscription: true };
  const sql = getDatabase();
  if (!sql) return { keepDeviceSubscription: true };
  await sql`DELETE FROM public.push_subscriptions WHERE patient_user_id = ${access.ownerId}::uuid AND household_profile_id=${access.profileId}::uuid AND subscriber_user_id=${data.user.id}::uuid AND endpoint = ${endpoint}`;
  const [remaining] = await sql`SELECT count(*)::int AS total FROM public.push_subscriptions WHERE endpoint=${endpoint}`;
  return { keepDeviceSubscription: Number(remaining?.total || 0) > 0 };
}

export async function addAppointment(_previous: CareActionState, formData: FormData): Promise<CareActionState> {
  const { data } = await auth.getSession();
  if (!data?.user) return { error: "Your session expired. Sign in again to save the appointment." };
  const access = await getCareAccess();
  if (!access || access.role !== "owner") return { error: "Only the family account owner can add appointments." };
  const title = String(formData.get("title") || "").trim();
  const date = String(formData.get("date") || "");
  const time = String(formData.get("time") || "");
  const provider = String(formData.get("provider") || "").trim();
  const location = String(formData.get("location") || "").trim();
  const notes = String(formData.get("notes") || "").trim();
  if (title.length < 1 || title.length > 120 || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) || provider.length > 120 || location.length > 180 || notes.length > 600) return { error: "Check the appointment details and try again." };
  const parsed = new Date(`${date}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) return { error: "Enter a valid appointment date." };
  const sql = getDatabase(); if (!sql) return { error: "We could not save this. Please ask your family helper to check the connection and try again." };
  const timeZone = access.timeZone;
  let local: Record<string, string> = {};
  try {
    const parts = new Intl.DateTimeFormat("en", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
    local = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  } catch { return { error: "The patient profile has an invalid time zone. Update it in profile settings." }; }
  if (`${date}T${time}` < `${local.year}-${local.month}-${local.day}T${local.hour}:${local.minute}`) return { error: "Choose a future time in the patient’s time zone." };
  try { await sql`INSERT INTO public.appointments (patient_user_id, household_profile_id, title, provider_name, location, notes, appointment_date, appointment_time, patient_time_zone, created_by)
    VALUES (${access.ownerId}::uuid, ${access.profileId}::uuid, ${title}, ${provider}, ${location}, ${notes}, ${date}::date, ${time}::time, ${timeZone}, ${data.user.id}::uuid)`; }
  catch { return { error: "We could not save the visit. Ask your family helper to check the connection and try again." }; }
  revalidatePath("/care");
  return { success: "Appointment saved." };
}

export async function updateAppointmentStatus(formData: FormData) {
  const { data } = await auth.getSession();
  if (!data?.user) return;
  const access = await getCareAccess();
  if (!access || access.role !== "owner") return;
  const id = String(formData.get("appointmentId") || "");
  const status = String(formData.get("status") || "");
  if (!/^[0-9a-f-]{36}$/i.test(id) || !["completed", "cancelled"].includes(status)) return;
  const sql = getDatabase(); if (!sql) return;
  await sql`UPDATE public.appointments SET status = ${status}, updated_at = now()
    WHERE id = ${id}::uuid AND patient_user_id = ${access.ownerId}::uuid AND household_profile_id=${access.profileId}::uuid AND status = 'scheduled'`;
  revalidatePath("/care");
}

export async function addMedicine(_previousState: CareActionState, formData: FormData): Promise<CareActionState> {
  const { data: session } = await auth.getSession();
  if (!session?.user) return { error: "Your session expired. Sign in again before changing the care plan." };
  const access = await getCareAccess();
  if (!access || access.role !== "owner") return { error: "Only the patient can add or change medicines." };
  const name = String(formData.get("name") || "").trim();
  const dose = String(formData.get("dose") || "").trim();
  const instructions = String(formData.get("instructions") || "").trim();
  const times = [...new Set(String(formData.get("times") || "").split(",").map((time) => time.trim()).filter(Boolean))];
  const startDate = String(formData.get("startDate") || "").trim();
  const endDate = String(formData.get("endDate") || "").trim();
  const stock = Number(formData.get("stock"));
  const expiryDate = String(formData.get("expiryDate") || "").trim();
  const threshold = Number(formData.get("threshold"));
  const unitsPerDose = Number(formData.get("unitsPerDose"));
  const stockUnit = String(formData.get("stockUnit") || "");
  if (name.length < 1 || name.length > 100) return { error: "Enter a medicine name of 1 to 100 characters." };
  if (dose.length < 1 || dose.length > 80) return { error: "Enter the prescribed dose exactly as provided by the care team." };
  if (instructions.length > 300) return { error: "Instructions must be 300 characters or fewer." };
  if (!times.length || times.length > 8 || times.some((time) => !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))) return { error: "Enter 1 to 8 valid times in 24-hour format, separated by commas (for example, 08:00, 20:00)." };
  const isValidDate = (value: string) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false; const [year, month, day] = value.split("-").map(Number); const parsed = new Date(Date.UTC(year, month - 1, day)); return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day; };
  if (!isValidDate(startDate) || (endDate && !isValidDate(endDate)) || (expiryDate && !isValidDate(expiryDate))) return { error: "Enter a valid start date, optional end date, and optional pack expiry date." };
  if (endDate && endDate < startDate) return { error: "End date must be on or after the start date." };
  if (!isQuantity(stock, 0, 99999)) return { error: "Stock must be from 0 to 99,999 with up to three decimal places." };
  if (!isQuantity(threshold, 0, 99999)) return { error: "Refill threshold must be from 0 to 99,999 with up to three decimal places." };
  if (!isQuantity(unitsPerDose, 0.001, 999) || !["units", "mL", "drops"].includes(stockUnit)) return { error: "Choose a stock unit and a dose quantity up to three decimal places." };

  const sql = getDatabase();
  if (!sql) return { error: "We could not save this. Please ask your family helper to check the connection and try again." };
  const medicineId = crypto.randomUUID();
  try {
    const statements = [
      sql`INSERT INTO public.medicines (id, user_id, household_profile_id, name, prescribed_dose, instructions, start_date, end_date, stock_quantity, refill_threshold, units_per_dose, stock_unit)
        VALUES (${medicineId}::uuid, ${session.user.id}::uuid, ${access.profileId}::uuid, ${name}, ${dose}, ${instructions}, ${startDate}::date, ${endDate || null}::date, ${Math.round(stock * 1000)}, ${Math.round(threshold * 1000)}, ${Math.round(unitsPerDose * 1000)}, ${stockUnit})`,
      ...(stock > 0 ? [sql`INSERT INTO public.medicine_stock_batches(user_id, household_profile_id, medicine_id, quantity_remaining, expiry_date, label)
        VALUES (${session.user.id}::uuid, ${access.profileId}::uuid, ${medicineId}::uuid, ${Math.round(stock * 1000)}, ${expiryDate || null}::date, ${expiryDate ? "" : "Expiry not entered"})`] : []),
      ...times.map((time) => sql`INSERT INTO public.medicine_schedules (user_id, medicine_id, household_profile_id, scheduled_time)
        VALUES (${session.user.id}::uuid, ${medicineId}::uuid, ${access.profileId}::uuid, ${time}::time)`),
    ];
    await sql.transaction(statements);
  } catch {
    return { error: "We could not save this medicine. Check the details or ask your family helper to check the connection." };
  }
  revalidatePath("/care");
  return { success: "Medicine added to the care plan." };
}

export async function updateMedicine(_previousState: CareActionState, formData: FormData): Promise<CareActionState> {
  const { data: session } = await auth.getSession();
  if (!session?.user) return { error: "Your session expired. Sign in again before editing the care plan." };
  const access = await getCareAccess();
  if (!access || access.role !== "owner") return { error: "Only the family account owner can edit medicines." };
  const id = String(formData.get("medicineId") || "");
  const name = String(formData.get("name") || "").trim();
  const dose = String(formData.get("dose") || "").trim();
  const instructions = String(formData.get("instructions") || "").trim();
  const times = [...new Set(String(formData.get("times") || "").split(",").map((time) => time.trim()).filter(Boolean))];
  const startDate = String(formData.get("startDate") || "").trim();
  const endDate = String(formData.get("endDate") || "").trim();
  const isValidDate = (value: string) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false; const [y,m,d]=value.split("-").map(Number); const parsed=new Date(Date.UTC(y,m-1,d)); return parsed.getUTCFullYear()===y&&parsed.getUTCMonth()===m-1&&parsed.getUTCDate()===d; };
  const threshold = Number(formData.get("threshold")); const units = Number(formData.get("unitsPerDose")); const stockUnit = String(formData.get("stockUnit") || "");
  if (!/^[0-9a-f-]{36}$/i.test(id) || name.length < 1 || name.length > 100 || dose.length < 1 || dose.length > 80 || instructions.length > 300) return { error: "Check the medicine name, dose, and instructions." };
  if (!times.length || times.length > 8 || times.some((time) => !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))) return { error: "Enter 1 to 8 valid times in 24-hour format." };
  if (!isValidDate(startDate) || (endDate && !isValidDate(endDate)) || (endDate && endDate < startDate)) return { error: "Check the medicine start and end dates." };
  if (!isQuantity(threshold, 0, 99999) || !isQuantity(units, 0.001, 999) || !["units", "mL", "drops"].includes(stockUnit)) return { error: "Check the refill threshold, stock unit, and units per dose." };
  const sql = getDatabase(); if (!sql) return { error: "We could not update this medicine. Please ask your family helper to check the connection and try again." };
  try {
    const [existing] = await sql`SELECT id FROM public.medicines WHERE id=${id}::uuid AND user_id=${access.ownerId}::uuid AND household_profile_id=${access.profileId}::uuid AND active=true LIMIT 1`;
    if (!existing) return { error: "This medicine is no longer active. Refresh the care plan." };
    await sql.transaction([
      sql`UPDATE public.medicines SET name=${name},prescribed_dose=${dose},instructions=${instructions},start_date=${startDate}::date,end_date=${endDate || null}::date,refill_threshold=${Math.round(threshold * 1000)},units_per_dose=${Math.round(units * 1000)},stock_unit=${stockUnit},updated_at=now() WHERE id=${id}::uuid AND user_id=${access.ownerId}::uuid AND household_profile_id=${access.profileId}::uuid`,
      sql`DELETE FROM public.medicine_schedules WHERE medicine_id=${id}::uuid AND user_id=${access.ownerId}::uuid AND household_profile_id=${access.profileId}::uuid`,
      ...times.map((time)=>sql`INSERT INTO public.medicine_schedules(user_id,medicine_id,household_profile_id,scheduled_time) VALUES(${access.ownerId}::uuid,${id}::uuid,${access.profileId}::uuid,${time}::time)`),
    ]);
  } catch { return { error: "The medicine could not be updated. Check its details and try again." }; }
  revalidatePath("/care");
  return { success: "Medicine details updated." };
}

export async function adjustMedicineStock(_previous: CareActionState, formData: FormData): Promise<CareActionState> {
  const { data } = await auth.getSession(); if (!data?.user) return { error: "Your session expired. Sign in again before changing stock." };
  const access = await getCareAccess(); if (!access || access.role !== "owner") return { error: "Only the family account owner can change stock." };
  const id = String(formData.get("medicineId") || ""); const delta = Number(formData.get("delta")); const reason = String(formData.get("reason") || "Refill or stock correction").trim().slice(0,160); const expiryDate = String(formData.get("expiryDate") || "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(id) || !isQuantity(delta, -99999, 99999) || delta === 0) return { error: "Enter a stock change between -99,999 and 99,999 with up to three decimal places." };
  if (expiryDate && !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) return { error: "Enter a valid pack expiry date." };
  const sql = getDatabase(); if (!sql) return { error: "We could not update the medicine stock. Please ask your family helper to check the connection and try again." };
  try {
    const result = await sql`SELECT public.change_stock_by_batch(${id}::uuid, ${access.ownerId}::uuid, ${access.profileId}::uuid, ${Math.round(delta * 1000)}, ${expiryDate || null}::date, ${reason}, NULL, 'Manual adjustment') AS next_quantity`;
    if (!result.length) return { error: "Stock was not changed. Check the current quantity and try again." };
  } catch { return { error: "We could not update the medicine stock. Ask your family helper to check the connection and try again." }; }
  revalidatePath("/care");
  return { success: "Stock updated and recorded in the care history." };
}

export async function discontinueMedicine(formData: FormData): Promise<void> {
  const { data } = await auth.getSession(); if (!data?.user) return;
  const access = await getCareAccess(); if (!access || access.role !== "owner") return;
  const id = String(formData.get("medicineId") || ""); if (!/^[0-9a-f-]{36}$/i.test(id)) return;
  const sql = getDatabase(); if (!sql) return;
  await sql`UPDATE public.medicines SET active=false,updated_at=now() WHERE id=${id}::uuid AND user_id=${access.ownerId}::uuid AND household_profile_id=${access.profileId}::uuid AND active=true`;
  revalidatePath("/care");
}

export async function reportDose(_previousState: CareActionState, formData: FormData): Promise<CareActionState> {
  const { data: session } = await auth.getSession();
  if (!session?.user) return { error: "Your session expired. Sign in again before reporting a dose." };
  const access = await getCareAccess();
  if (!access || (access.role !== "owner" && (!access.scopes.has("confirmations") || !access.scopes.has("schedule")))) return { error: "Dose reporting requires permission to view both the medicine schedule and dose reports." };
  const doseEventId = String(formData.get("doseEventId") || "");
  const status = String(formData.get("status") || "");
  const reporterType = String(formData.get("reporterType") || "");
  const helperName = String(formData.get("helperName") || "").trim().replace(/\s+/g, " ");
  const accountMember = access.role !== "owner";
  if (!accountMember && (!["patient", "helper"].includes(reporterType) || helperName.length > 60 || (reporterType === "patient" && helperName))) return { error: "Choose who is recording this report." };
  const accountName = String(session.user.name || session.user.email || "Verified caregiver").trim().slice(0, 60);
  const reporterLabel = accountMember ? (access.role === "patient" ? `Patient: ${accountName}` : `${access.role === "secondary_caregiver" ? "Family helper" : "Family member"}: ${accountName}`) : reporterType === "helper" ? (helperName ? `Family helper: ${helperName}` : "Family helper") : "Patient";
  if (!/^[0-9a-f-]{36}$/i.test(doseEventId) || !["reported_taken", "reported_not_taken"].includes(status)) return { error: "That dose report is invalid. Refresh the care plan and try again." };
  const sql = getDatabase();
  if (!sql) return { error: "We could not save this report. Please ask your family helper to check the connection and try again. The dose is still unconfirmed." };
  try {
    const updated = await sql`UPDATE public.dose_events SET status = ${status}, reported_by = ${session.user.id}::uuid, reported_by_label = ${reporterLabel}, reported_at = now()
      WHERE id = ${doseEventId}::uuid AND user_id = ${access.ownerId}::uuid AND household_profile_id=${access.profileId}::uuid AND status = 'pending' RETURNING id`;
    if (!updated.length) return { error: "This dose has already been reported or is no longer available." };
  } catch {
    return { error: "We could not save this report. Check the connection and try again. The dose is still unconfirmed." };
  }
  revalidatePath("/care");
  revalidatePath("/family");
  return { success: status === "reported_taken" ? "Taken report saved. Stock was adjusted once." : "Not-taken report saved. Stock was not changed." };
}

export async function correctDoseReport(_previousState: CareActionState, formData: FormData): Promise<CareActionState> {
  const { data: session } = await auth.getSession();
  if (!session?.user) return { error: "Your session expired. Sign in again before correcting a dose report." };
  const access = await getCareAccess();
  if (!access || (access.role !== "owner" && (!access.scopes.has("confirmations") || !access.scopes.has("schedule")))) return { error: "Dose report corrections require permission to view both the medicine schedule and dose reports." };
  const doseEventId = String(formData.get("doseEventId") || "");
  const status = String(formData.get("status") || "");
  const reporterType = String(formData.get("reporterType") || "");
  const helperName = String(formData.get("helperName") || "").trim().replace(/\s+/g, " ");
  if (!/^[0-9a-f-]{36}$/i.test(doseEventId) || !["reported_taken", "reported_not_taken"].includes(status)) return { error: "Choose a valid corrected report." };
  const accountMember = access.role !== "owner";
  if (!accountMember && (!["patient", "helper"].includes(reporterType) || helperName.length > 60 || (reporterType === "patient" && helperName))) return { error: "Choose who is correcting this report." };
  const accountName = String(session.user.name || session.user.email || "Verified caregiver").trim().slice(0, 60);
  const label = accountMember ? (access.role === "patient" ? `Patient: ${accountName}` : `${access.role === "secondary_caregiver" ? "Family helper" : "Family member"}: ${accountName}`) : reporterType === "helper" ? (helperName ? `Family helper: ${helperName}` : "Family helper") : "Patient";
  const sql = getDatabase();
  if (!sql) return { error: "Dose report history is not ready. Please ask your family helper to check this later." };
  try {
    const rows = await sql`SELECT public.correct_dose_report(${doseEventId}::uuid, ${access.profileId}::uuid, ${access.ownerId}::uuid, ${session.user.id}::uuid, ${status}, ${label}) AS corrected`;
    if (!rows[0]?.corrected) return { error: "This dose report could not be corrected. Refresh and check its current status." };
  } catch {
    return { error: "Dose report history is not ready. Please ask your family helper to check this later." };
  }
  revalidatePath("/care");
  revalidatePath("/family");
  return { success: "Dose report corrected. The change and any stock adjustment were recorded in the care history." };
}


import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/server";
import { getDatabase } from "@/lib/database";
import { getCareAccess } from "@/lib/care-access";
import { signOut } from "@/app/auth/actions";
import { DoseReportForm, HearTextButton, MedicineForm, MedicineManager, PrintTodaySchedule, SnoozeDoseReminder } from "./CareForms";
import { AppointmentForm } from "./AppointmentForm";
import { ReminderSettings } from "./ReminderSettings";
import { MedicalRecordsPanel } from "@/app/records/RecordComponents";
import { getLanguageOption, getLocale, type Locale } from "@/lib/i18n";
import { tr } from "@/lib/translations";
import { LanguageSwitcher } from "@/app/LanguageSwitcher";
import { ActivityTimeline } from "./ActivityTimeline";
import { loadActivityPage } from "@/lib/activity";
import { EmergencyContacts } from "./EmergencyContacts";
import { ProfileSwitcher } from "./ProfileSwitcher";
import { AccessibleCareControls } from "./AccessibleCareControls";

export const dynamic = "force-dynamic";

function localDateInTimeZone(timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function formatFamiliarTime(value: string, locale: Locale) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return "";
  if (locale !== "hi") return new Date(`1970-01-01T${value}:00Z`).toLocaleTimeString(getLanguageOption(locale).tag, { hour: "numeric", minute: "2-digit", timeZone: "UTC" });
  const [rawHour, rawMinute] = value.split(":").map(Number);
  const hour = rawHour % 12 || 12;
  const minute = rawMinute ? `:${String(rawMinute).padStart(2, "0")}` : "";
  if (locale === "hi") {
    const part = rawHour === 0 || rawHour >= 21 ? "रात" : rawHour < 12 ? "सुबह" : rawHour < 17 ? "दोपहर" : "शाम";
    return `${part} ${hour}${minute} बजे`;
  }
  const part = rawHour === 0 || rawHour >= 21 ? "at night" : rawHour < 12 ? "in the morning" : rawHour < 17 ? "in the afternoon" : "in the evening";
  return `${hour}${minute} ${part}`;
}

async function optionalRows<T>(query: Promise<T[]>) {
  try { return { rows: await query, ready: true }; }
  catch { return { rows: [] as T[], ready: false }; }
}

export default async function CarePage() {
  const { data: session } = await auth.getSession();
  if (!session?.user) redirect("/auth/sign-in");
  const locale = await getLocale();
  const access = await getCareAccess();
  if (!access) return <main className="page-shell"><section className="account-card"><h1>{tr(locale, "Set up your patient profile")}</h1><p>{tr(locale, "Create a patient profile before using the care plan.")}</p><Link className="action-button" href="/account">{tr(locale, "Set up profile")}</Link></section></main>;
  const sql = getDatabase();
  if (!sql) return <main className="page-shell"><section className="account-card"><h1>{locale === "hi" ? "देखभाल योजना अभी नहीं खुल सकी" : "We could not open the care plan"}</h1><p>{locale === "hi" ? "परिवार के मददगार से कनेक्शन जाँचने और थोड़ी देर बाद फिर कोशिश करने को कहें।" : "Ask your family helper to check the connection and try again shortly."}</p></section></main>;

  const profile = { name: access.profileName, time_zone: access.timeZone };
  const householdProfiles = access.role === "owner" ? await sql`SELECT id::text, name, relationship, time_zone, is_primary FROM public.household_profiles WHERE household_user_id = ${access.ownerId}::uuid
    UNION ALL SELECT DISTINCT h.id::text,h.name,h.relationship,h.time_zone,false FROM public.household_profiles h JOIN public.care_group_members m ON m.household_profile_id=h.id
      WHERE m.member_user_id=${session.user.id}::uuid AND m.status='active' AND h.household_user_id<>${session.user.id}::uuid
    ORDER BY is_primary DESC,name` : await sql`SELECT h.id::text,h.name,h.relationship,h.time_zone,h.is_primary FROM public.household_profiles h JOIN public.care_group_members m ON m.household_profile_id=h.id WHERE m.member_user_id=${session.user.id}::uuid AND m.status='active' ORDER BY m.created_at,h.name`;
  const timeZone = String(profile.time_zone || "Asia/Kolkata");
  const localDate = localDateInTimeZone(timeZone);

  if (access.role === "owner") await sql`INSERT INTO public.dose_events (user_id, medicine_id, household_profile_id, scheduled_date, scheduled_time)
    SELECT m.user_id, m.id, m.household_profile_id, timezone(h.time_zone,now())::date, schedule.scheduled_time
    FROM public.medicines m JOIN public.household_profiles h ON h.id=m.household_profile_id
    JOIN public.medicine_schedules schedule ON schedule.medicine_id = m.id AND schedule.user_id = m.user_id AND schedule.household_profile_id=m.household_profile_id
    WHERE m.user_id = ${access.ownerId}::uuid AND h.household_user_id=${access.ownerId}::uuid AND m.active = true
      AND m.start_date <= timezone(h.time_zone,now())::date AND (m.end_date IS NULL OR m.end_date >= timezone(h.time_zone,now())::date)
    ON CONFLICT (medicine_id, scheduled_date, scheduled_time) DO NOTHING`;
  else await sql`INSERT INTO public.dose_events (user_id, medicine_id, household_profile_id, scheduled_date, scheduled_time)
    SELECT m.user_id,m.id,m.household_profile_id,${localDate}::date,schedule.scheduled_time FROM public.medicines m
    JOIN public.medicine_schedules schedule ON schedule.medicine_id=m.id AND schedule.user_id=m.user_id AND schedule.household_profile_id=m.household_profile_id
    WHERE m.user_id=${access.ownerId}::uuid AND m.household_profile_id=${access.profileId}::uuid AND m.active=true AND m.start_date<=${localDate}::date AND (m.end_date IS NULL OR m.end_date>=${localDate}::date)
    ON CONFLICT (medicine_id,scheduled_date,scheduled_time) DO NOTHING`;

  const canSeeSchedule = access.role === "owner" || access.scopes.has("schedule");
  const canSeeStock = access.role === "owner" || access.scopes.has("stock");
  const canSeeConfirmations = access.role === "owner" || access.scopes.has("confirmations");
  const canSeeAppointments = access.role === "owner" || access.scopes.has("appointments");
  const canSeeRecords = access.role === "owner" || access.scopes.has("records");
  // Every invited member can record a report when the schedule and report are shared.
  const canReport = access.role === "owner" || (canSeeConfirmations && canSeeSchedule);
  const [medicines, doses, appointments, reminderResult, records, recordAudit, familyReminderResult, emailReminderResult] = await Promise.all([
    sql`SELECT m.id::text AS id, m.name, m.prescribed_dose, m.instructions, m.stock_quantity::numeric / 1000.0 AS stock_quantity, m.refill_threshold::numeric / 1000.0 AS refill_threshold, m.units_per_dose::numeric / 1000.0 AS units_per_dose, m.stock_unit, m.start_date::text AS start_date, COALESCE(m.end_date::text,'') AS end_date,
        COALESCE((SELECT string_agg((b.quantity_remaining::numeric/1000.0)::text || ' ' || m.stock_unit || ' · ' || CASE WHEN b.expiry_date IS NULL THEN ${locale === "hi" ? "समाप्ति तारीख दर्ज नहीं" : "Expiry not entered"} WHEN b.expiry_date<${localDate}::date THEN ${locale === "hi" ? "समाप्त" : "Expired"} || ' ' || to_char(b.expiry_date,'YYYY-MM-DD') ELSE ${locale === "hi" ? "समाप्ति" : "Expires"} || ' ' || to_char(b.expiry_date,'YYYY-MM-DD') END, '; ' ORDER BY b.expiry_date NULLS LAST) FROM public.medicine_stock_batches b WHERE b.medicine_id=m.id AND b.quantity_remaining>0),'Expiry not entered') AS expiry_summary,
        COALESCE(string_agg(to_char(s.scheduled_time, 'HH24:MI'), ', ' ORDER BY s.scheduled_time), '') AS schedule_label
      FROM public.medicines m LEFT JOIN public.medicine_schedules s ON s.medicine_id = m.id AND s.user_id = m.user_id
      WHERE m.user_id = ${access.ownerId}::uuid AND m.household_profile_id = ${access.profileId}::uuid AND m.active = true AND ${canSeeSchedule}
      GROUP BY m.id ORDER BY m.name`,
    sql`SELECT d.id::text AS id, d.status, d.reported_by_label, CASE WHEN ${canSeeSchedule} THEN to_char(d.scheduled_time, 'HH24:MI') ELSE '' END AS local_time,
        extract(epoch from ((d.scheduled_date + d.scheduled_time) AT TIME ZONE ${timeZone}))::bigint AS due_epoch,
        CASE WHEN ${canSeeSchedule} THEN m.name ELSE 'Scheduled dose' END AS medicine_name,
        CASE WHEN ${canSeeSchedule} THEN m.prescribed_dose ELSE '' END AS prescribed_dose,
        CASE WHEN ${canSeeSchedule} THEN m.instructions ELSE '' END AS instructions
      FROM public.dose_events d JOIN public.medicines m ON m.id = d.medicine_id AND m.user_id = d.user_id
      WHERE d.user_id = ${access.ownerId}::uuid AND d.household_profile_id = ${access.profileId}::uuid AND d.scheduled_date = ${localDate}::date AND ${access.role === "owner" || canSeeConfirmations}
      ORDER BY d.scheduled_time, m.name`,
    sql`SELECT id::text AS id, title, provider_name, location, notes, appointment_date::text, to_char(appointment_time, 'HH24:MI') AS appointment_time, status
      FROM public.appointments WHERE patient_user_id = ${access.ownerId}::uuid AND household_profile_id = ${access.profileId}::uuid AND ${canSeeAppointments}
      ORDER BY appointment_date, appointment_time LIMIT 50`,
    optionalRows(sql`SELECT enabled, lead_minutes FROM public.medication_reminder_preferences
      WHERE patient_user_id = ${access.ownerId}::uuid AND household_profile_id = ${access.profileId}::uuid AND ${access.role === "owner" || access.role === "patient"} LIMIT 1`),
    sql`SELECT id::text AS id, label, record_type, original_filename, file_size, extracted_text, created_at::text AS created_at
      FROM public.medical_records WHERE patient_user_id = ${access.ownerId}::uuid AND household_profile_id = ${access.profileId}::uuid AND ${canSeeRecords}
      ORDER BY created_at DESC LIMIT 100`,
    sql`SELECT audit.action, COALESCE(NULLIF(user_row.name, ''), user_row.email, 'Former caregiver') AS actor, audit.created_at::text AS created_at
      FROM public.medical_record_access_log audit LEFT JOIN neon_auth."user" user_row ON user_row.id = audit.actor_user_id
      WHERE audit.patient_user_id = ${access.ownerId}::uuid AND audit.household_profile_id = ${access.profileId}::uuid AND ${access.role === "owner" || access.role === "patient"}
      ORDER BY audit.created_at DESC LIMIT 20`,
    optionalRows(sql`SELECT d.id::text AS id, extract(epoch from ((d.scheduled_date+d.scheduled_time) AT TIME ZONE h.time_zone))::bigint AS due_epoch,
        p.enabled,p.lead_minutes,h.id::text AS profile_id
      FROM public.dose_events d JOIN public.household_profiles h ON h.id=d.household_profile_id
      LEFT JOIN public.medication_reminder_preferences p ON p.patient_user_id=d.user_id AND p.household_profile_id=d.household_profile_id
      WHERE d.user_id=${access.ownerId}::uuid AND h.household_user_id=${access.ownerId}::uuid AND d.status='pending'
        AND d.scheduled_date=timezone(h.time_zone,now())::date ORDER BY d.scheduled_time,h.name`),
    optionalRows(sql`SELECT dose_emails,expiry_emails,email_address FROM public.reminder_email_preferences WHERE patient_user_id=${access.ownerId}::uuid AND household_profile_id=${access.profileId}::uuid AND ${access.role === "owner" || access.role === "patient"} LIMIT 1`),
  ]);
  const reminderPreference = reminderResult.rows;
  const familyReminderDoses = familyReminderResult.rows;
  let pushEnabled = false;
  let pushSchemaReady = true;
  if (access.role === "owner" || access.role === "patient") {
    try {
      const [row] = await sql`SELECT EXISTS(SELECT 1 FROM public.push_subscriptions WHERE patient_user_id=${access.ownerId}::uuid AND household_profile_id=${access.profileId}::uuid AND subscriber_user_id=${session.user.id}::uuid) AS enabled`;
      pushEnabled = Boolean(row?.enabled);
    } catch { pushSchemaReady = false; }
  }

  let timelineReady = true;
  let activityPage: Awaited<ReturnType<typeof loadActivityPage>> = { events: [], hasMore: false };
  try {
    activityPage = await loadActivityPage(access.ownerId, access, locale);
  } catch {
    timelineReady = false;
  }
  let emergencyContactsReady = true;
  let emergencyContacts: Array<{ id: string; name: string; relationship: string; phone_number: string; is_primary: boolean }> = [];
  if (access.role === "owner" || access.scopes.has("records")) {
    try {
      const contactRows = await sql`SELECT id::text AS id, name, relationship, phone_number, is_primary
        FROM public.emergency_contacts WHERE patient_user_id = ${access.ownerId}::uuid AND household_profile_id = ${access.profileId}::uuid ORDER BY is_primary DESC, created_at, id`;
      emergencyContacts = contactRows as unknown as typeof emergencyContacts;
    } catch {
      emergencyContactsReady = false;
    }
  }
  const nextScheduledDose = doses.find((dose) => String(dose.status) === "pending");
  const nextDoseText = canSeeSchedule && nextScheduledDose ? `${formatFamiliarTime(String(nextScheduledDose.local_time), locale)}, ${String(nextScheduledDose.medicine_name)}, ${String(nextScheduledDose.prescribed_dose)}${nextScheduledDose.instructions ? `, ${String(nextScheduledDose.instructions)}` : ""}` : "";

  return <main className="page-shell care-page">
    <header className="page-header"><Link className="brand" href="/"><span className="brand-mark" aria-hidden="true">+</span><span>tablet<span className="brand-light">time</span></span></Link><div className="user-menu"><LanguageSwitcher locale={locale}/><ProfileSwitcher profiles={householdProfiles as unknown as import("@/app/account/HouseholdProfiles").HouseholdProfileRow[]} selectedId={access.profileId} locale={locale}/><span>{String(profile.name)} · {timeZone}</span>{access.role === "owner" && <><Link href="/account">{tr(locale, "Profile")}</Link><Link href="/family">{tr(locale, "Family access")}</Link></>}<form action={signOut}><button className="text-button" type="submit">{tr(locale, "Sign out")}</button></form></div></header>
    <div className="care-page-heading"><div><p className="eyebrow">{tr(locale, "CONNECTED CARE PLAN")}</p><h1>{String(profile.name)} · {tr(locale, "Care plan")}</h1><p>{tr(locale, access.role === "owner" || access.role === "patient" ? "Schedule and dose reports saved to your account." : "Shared with you by the family account owner.")} · {locale === "hi" ? `मरीज़ का समय क्षेत्र: ${timeZone}` : `Patient time zone: ${timeZone}`}</p></div><span className="preview-chip">{tr(locale, access.role === "owner" || access.role === "patient" ? "Patient account" : access.role.replace("_", " "))}</span></div>
    <AccessibleCareControls patientName={String(profile.name)} profileId={access.profileId} locale={locale} nextDose={nextDoseText} scheduleShared={canSeeSchedule} defaultGuided={access.role === "owner" || access.role === "patient"} />
    <div className="preview-note" role="note"><strong>{tr(locale, "Reports reflect what a person entered; they cannot verify that a medicine was taken. Follow the prescriber’s instructions.")}</strong></div>
    <div className="printable-schedule" id="printable-today-schedule"><section className="care-panel" aria-labelledby="today-dose-title"><div className="care-section-heading"><div><h2 id="today-dose-title" data-next-label={locale === "hi" ? "आज की अगली दवा" : "Next medicine for today"}>{tr(locale, "Today’s schedule")}</h2><p>{new Date(`${localDate}T12:00:00Z`).toLocaleDateString(getLanguageOption(locale).tag, { dateStyle: "full", timeZone: "UTC" })}{canSeeConfirmations || access.role === "owner" ? ` · ${doses.length} ${tr(locale, doses.length === 1 ? "dose" : "doses")}` : ""}</p></div>{canSeeSchedule && <PrintTodaySchedule locale={locale}/>}</div>
      {!canSeeConfirmations && access.role !== "owner" ? <div className="care-empty"><strong>{tr(locale, "Dose reports are not shared")}</strong><p>{tr(locale, "The patient can change this in family access settings.")}</p></div> : doses.length ? <>{!canSeeSchedule && access.role !== "owner" && <p className="care-disclaimer">{locale === "hi" ? "खुराक रिपोर्ट साझा हैं, लेकिन दवा का नाम और समय साझा नहीं है। गलत रिपोर्ट से बचने के लिए रिपोर्ट दर्ज करने की सुविधा बंद है। मरीज़ से दवा की समय-सारणी साझा करने को कहें।" : "Dose reports are shared, but medicine names and times are hidden. Reporting is disabled to help prevent choosing the wrong dose. Ask the patient to share the medicine schedule."}</p>}<div className="care-dose-list">{doses.map((dose) => <article className="care-dose-card" key={String(dose.id)}><div className="care-dose-time">{formatFamiliarTime(String(dose.local_time), locale) || (locale === "hi" ? "समय साझा नहीं" : "Time not shared")}</div><div className="care-dose-info"><h3>{String(dose.medicine_name)}</h3><p>{String(dose.prescribed_dose)}{dose.instructions ? ` · ${String(dose.instructions)}` : ""}</p><span className={`dose-status ${String(dose.status)}`}>{tr(locale, dose.status === "pending" ? "Unconfirmed" : dose.status === "reported_taken" ? "Reported taken" : "Reported not taken")}</span>{canSeeSchedule && <HearTextButton locale={locale} text={`${locale === "hi" ? "दवा" : "Medicine"}. ${String(dose.medicine_name)}. ${String(dose.prescribed_dose)}. ${formatFamiliarTime(String(dose.local_time), locale)}. ${String(dose.instructions || "")}`} />}</div>{(canReport || dose.status !== "pending") && <DoseReportForm locale={locale} patientName={String(profile.name)} reporterLabel={dose.reported_by_label ? String(dose.reported_by_label) : undefined} accountReporter={access.role !== "owner"} canCorrect={canReport} doseEventId={String(dose.id)} status={String(dose.status)} />}{dose.status === "pending" && canReport && <SnoozeDoseReminder profileId={access.profileId} doseEventId={String(dose.id)} locale={locale} />}</article>)}</div></> : canSeeSchedule || access.role === "owner" ? <div className="care-empty"><strong>{locale === "hi" ? "आज कोई दवा लेने का समय नहीं है।" : "No medicine is scheduled for today."}</strong><p>{locale === "hi" ? "अगर आपको दवा की उम्मीद थी, तो परिवार के मददगार से समय-सारणी जाँचने को कहें।" : "If you expected a medicine, ask your family helper to check the schedule."}</p></div> : <div className="care-empty"><strong>{locale === "hi" ? "आज की रिपोर्ट उपलब्ध नहीं है" : "No dose reports are available today"}</strong></div>}
    </section></div>
    <section className="care-panel" aria-labelledby="medicine-list-title"><div className="care-section-heading"><div><h2 id="medicine-list-title">{tr(locale, "Active medicines")}</h2><p>{medicines.length} {tr(locale, medicines.length === 1 ? "medicine" : "medicines")} {tr(locale, "on this account")}</p></div></div><p className="care-disclaimer">{locale === "hi" ? "दवा का स्टॉक दर्ज रिपोर्टों और बदलावों से निकला अनुमान है। डिब्बे में बची मात्रा से मिलान करें।" : "Stock is an estimate based on reports and manual changes. Reconcile it with the medicine container."}</p><Link className="text-button stock-history-link" href="#care-activity">{locale === "hi" ? "स्टॉक और खुराक का इतिहास देखें" : "View dose and stock history"}</Link>
      {!canSeeSchedule && access.role !== "owner" ? <div className="care-empty"><strong>{tr(locale, "Medicine schedule is not shared")}</strong><p>{tr(locale, "The patient can change this in family access settings.")}</p></div> : medicines.length ? <div className="care-medicine-list">{medicines.map((medicine) => <article className="care-medicine-card" key={String(medicine.id)}><div><h3>{String(medicine.name)}</h3><p>{String(medicine.prescribed_dose)}{medicine.instructions ? ` · ${String(medicine.instructions)}` : ""}</p><HearTextButton locale={locale} text={`${String(medicine.name)}. ${String(medicine.prescribed_dose)}. ${String(medicine.instructions || "")}. ${locale === "hi" ? "रोज़ का समय" : "Daily times"}: ${String(medicine.schedule_label || "")}`} /></div><div className="care-medicine-meta"><span><small>{tr(locale, "SCHEDULE")}</small><strong>{String(medicine.schedule_label || (locale === "hi" ? "समय निर्धारित नहीं" : "No times set"))}</strong></span>{canSeeStock && <span><small>{tr(locale, "STOCK")}</small><strong>{String(medicine.stock_quantity)} {String(medicine.stock_unit)} · {locale === "hi" ? "फिर से भरें:" : "refill at"} {String(medicine.refill_threshold)} {String(medicine.stock_unit)}</strong><small>{locale === "hi" ? "पैक:" : "Pack dates:"} {String(medicine.expiry_summary)}</small></span>}</div>{access.role === "owner" && <MedicineManager locale={locale} medicine={{ id:String(medicine.id),name:String(medicine.name),prescribed_dose:String(medicine.prescribed_dose),instructions:String(medicine.instructions),schedule_label:String(medicine.schedule_label),stock_quantity:Number(medicine.stock_quantity),refill_threshold:Number(medicine.refill_threshold),units_per_dose:Number(medicine.units_per_dose),stock_unit:String(medicine.stock_unit || "units"),start_date:String(medicine.start_date),end_date:String(medicine.end_date) }} />}</article>)}</div> : <div className="care-empty"><strong>{tr(locale, "No medicines added yet")}</strong><p>{tr(locale, "Add the prescribed details below. Tablet Time will not infer a dose.")}</p></div>}
    </section>
    {(access.role === "owner" || access.role === "patient") && <ReminderSettings locale={locale} enabled={Boolean(reminderPreference[0]?.enabled)} leadMinutes={Number(reminderPreference[0]?.lead_minutes ?? 0)} reminderStorageReady={reminderResult.ready && familyReminderResult.ready && emailReminderResult.ready} pushEnabled={pushEnabled} pushSchemaReady={pushSchemaReady} pushSenderConfigured={Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT && process.env.CRON_SECRET)} emailDoseEnabled={Boolean(emailReminderResult.rows[0]?.dose_emails)} emailExpiryEnabled={Boolean(emailReminderResult.rows[0]?.expiry_emails)} emailAddress={String(emailReminderResult.rows[0]?.email_address || session.user.email || "")} emailSenderConfigured={Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM && process.env.CRON_SECRET)} doses={familyReminderDoses.filter((dose) => access.role !== "patient" || String(dose.profile_id) === access.profileId).map((dose) => ({ id:String(dose.id),dueEpoch:Number(dose.due_epoch),profileId:String(dose.profile_id),enabled:Boolean(dose.enabled),leadMinutes:Number(dose.lead_minutes ?? 0) }))} />}
    {(access.role === "owner" || access.scopes.has("records")) && <EmergencyContacts contacts={emergencyContacts} available={emergencyContactsReady} locale={locale} canManage={access.role === "owner"} />}
    <AppointmentForm locale={locale} patientName={String(profile.name)} patientTimeZone={timeZone} medicines={canSeeSchedule || access.role === "owner" ? medicines.map((medicine) => ({name:String(medicine.name),prescribed_dose:String(medicine.prescribed_dose),instructions:String(medicine.instructions),schedule_label:String(medicine.schedule_label)})) : []} appointments={appointments.map((appointment) => ({ id: String(appointment.id), title: String(appointment.title), provider_name: String(appointment.provider_name), location: String(appointment.location), notes: String(appointment.notes), appointment_date: String(appointment.appointment_date), appointment_time: String(appointment.appointment_time), status: String(appointment.status) }))} canManage={access.role === "owner"} canSee={canSeeAppointments} localDate={localDate} />
    <ActivityTimeline events={activityPage.events} hasMore={activityPage.hasMore} locale={locale} canSee={access.role === "owner" || activityPage.events.length > 0} ready={timelineReady} />
    <MedicalRecordsPanel locale={locale} records={records.map((record) => ({ id: String(record.id), label: String(record.label), record_type: String(record.record_type), original_filename: String(record.original_filename), file_size: Number(record.file_size), extracted_text: String(record.extracted_text || ""), created_at: String(record.created_at) }))} audit={recordAudit.map((item) => ({ action: String(item.action), actor: String(item.actor), created_at: String(item.created_at) }))} canSee={canSeeRecords} canManage={access.role === "owner"} />
    {access.role === "owner" && <section className="care-panel care-add-panel"><MedicineForm locale={locale} localDate={localDate} /></section>}
    <p className="care-footnote">{locale === "hi" ? "हर दवा, समय और मरीज़ की स्थानीय तारीख के लिए खुराक की घटना एक बार बनती है। ली गई खुराक की रिपोर्ट स्टॉक एक बार घटाती है; न ली गई खुराक स्टॉक नहीं बदलती।" : "Dose events are generated once per medicine, schedule time, and patient-local date. A taken report lowers stock once; a not-taken report does not change stock."}</p>
  </main>;
}

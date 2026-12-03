import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/server";
import { getDatabase } from "@/lib/database";
import { signOut } from "@/app/auth/actions";
import { ProfileForm } from "./ProfileForm";
import { getLocale } from "@/lib/i18n";
import { tr } from "@/lib/translations";
import { LanguageSwitcher } from "@/app/LanguageSwitcher";
import { HouseholdProfiles, type HouseholdProfileRow } from "./HouseholdProfiles";
import { cookies } from "next/headers";

export const dynamic = "force-dynamic";

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ householdError?: string; reminder?: string }> }) {
  const { data: session } = await auth.getSession();
  if (!session?.user) redirect("/auth/sign-in");
  const locale = await getLocale();
  const sql = getDatabase();
  let profile: { name: string; preferred_name: string; relationship: string; time_zone: string } | null = null;
  let databaseError = false;
  let householdProfiles: HouseholdProfileRow[] = [];
  if (sql) {
    try {
      const row = (await sql`SELECT name, preferred_name, relationship, time_zone FROM public.patient_profiles WHERE user_id = ${session.user.id}::uuid LIMIT 1`)[0];
      if (row) profile = { name: String(row.name), preferred_name: String(row.preferred_name), relationship: String(row.relationship), time_zone: String(row.time_zone) };
      householdProfiles = await sql`SELECT id::text, name, relationship, time_zone, is_primary FROM public.household_profiles WHERE household_user_id = ${session.user.id}::uuid ORDER BY is_primary DESC, created_at, id` as unknown as HouseholdProfileRow[];
    } catch {
      databaseError = true;
    }
  }
  const selectedId = (await cookies()).get("tablet-time-selected-profile")?.value || householdProfiles[0]?.id || "";
  const params = await searchParams;
  const errorKey = params.householdError || "";
  const householdError: Record<string, string> = { name: "Enter a name between 2 and 80 characters.", details: "Check the relationship and time zone fields.", timezone: "Enter a valid time zone, such as Asia/Kolkata.", database: "We could not save this profile. Ask your family helper to check the connection and try again.", limit: "A household can have up to 12 profiles.", owner: "Only the family account owner can change this profile.", profile: "This profile could not be found in your account." };
  return <main className="page-shell">
    <header className="page-header"><Link className="brand" href="/"><span className="brand-mark" aria-hidden="true">+</span><span>tablet<span className="brand-light">time</span></span></Link><div className="user-menu"><LanguageSwitcher locale={locale}/><span>{locale === "hi" ? "साइन इन:" : "Signed in as"} {session.user.email}</span><form action={signOut}><button className="text-button" type="submit">{tr(locale, "Sign out")}</button></form></div></header>
    <section className="account-card"><p className="eyebrow">{locale === "hi" ? "आपकी देखभाल जगह" : "YOUR CARE SPACE"}</p><h1>{tr(locale, "Patient profile")}</h1><p>{locale === "hi" ? "यह प्रोफ़ाइल आपके परिवार खाते से जुड़ी है।" : "This profile belongs to your family account."}</p>
      {params.reminder === "1" && <div className="preview-note account-reminder-note" role="status"><strong>{locale === "hi" ? "दवा की याद दिलाई गई है। नीचे से सही व्यक्ति की प्रोफ़ाइल चुनें।" : "A medicine reminder is due. Choose the right person’s profile below."}</strong></div>}
      {!sql && <p className="auth-error" role="status">{locale === "hi" ? "अभी जानकारी सहेजी नहीं जा सकी। परिवार के मददगार से कनेक्शन जाँचने को कहें।" : "We could not save this right now. Ask your family helper to check the connection."}</p>}
      {databaseError && <p className="auth-error" role="status">{locale === "hi" ? "अभी कनेक्शन नहीं मिला। थोड़ी देर बाद फिर कोशिश करें या परिवार के मददगार से पूछें।" : "We could not connect right now. Try again shortly or ask your family helper."}</p>}
      <ProfileForm locale={locale} profile={profile} />
    </section>
    {sql && householdProfiles.length > 0 && <HouseholdProfiles profiles={householdProfiles} selectedId={selectedId} error={tr(locale, householdError[errorKey] || "")} locale={locale} />}
    <section className="account-card account-export-card" aria-labelledby="export-title">
      <p className="eyebrow">{locale === "hi" ? "आपका डेटा" : "YOUR DATA"}</p>
      <h2 id="export-title">{locale === "hi" ? "परिवार खाते की एक प्रति डाउनलोड करें" : "Download a copy of your family account"}</h2>
      <p>{locale === "hi" ? "इस ZIP फ़ाइल में प्रोफ़ाइल, दवाएँ, समय-सारणी, दर्ज रिपोर्ट, स्टॉक इतिहास, अपॉइंटमेंट, साझा करने की सेटिंग और चिकित्सा रिकॉर्ड शामिल हैं। फ़ाइल निजी जानकारी रखती है। इसे सुरक्षित जगह पर रखें और साझा फ़ोन पर डाउनलोड के बाद हटा दें।" : "The ZIP file includes profiles, medicines, schedules, entered reports, stock history, appointments, sharing settings, and medical records. It contains private information. Keep it somewhere safe and remove it from a shared phone after downloading."}</p>
      <a className="action-button" href="/account/export">{locale === "hi" ? "मेरी जानकारी डाउनलोड करें" : "Download my account data"}</a>
    </section>
  </main>;
}

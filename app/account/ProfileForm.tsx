"use client";

import { useActionState } from "react";
import { savePatientProfile, type ProfileActionState } from "./actions";
import type { Locale } from "@/lib/i18n";
import { tr, trError } from "@/lib/translations";

export function ProfileForm({ profile, locale = "en" }: { profile: { name: string; preferred_name: string; relationship: string; time_zone: string } | null; locale?: Locale }) {
  const [state, formAction, pending] = useActionState<ProfileActionState, FormData>(savePatientProfile, null);
  return <form className="profile-form" action={formAction}>
    <label className="auth-field"><span>{locale === "hi" ? "मरीज़ का पूरा नाम" : "Patient’s full name"}</span><input name="name" required minLength={2} maxLength={80} defaultValue={profile?.name || ""} placeholder={locale === "hi" ? "मरीज़ का नाम लिखें" : "Enter the patient name"} /></label>
    <label className="auth-field"><span>{locale === "hi" ? "पसंदीदा नाम" : "Preferred name"}</span><input name="preferredName" maxLength={40} defaultValue={profile?.preferred_name || ""} placeholder={locale === "hi" ? "वैकल्पिक" : "Optional"} /></label>
    <label className="auth-field"><span>{locale === "hi" ? "मरीज़ से आपका संबंध" : "Your relationship to the patient"}</span><select name="relationship" defaultValue={profile?.relationship || "Self"}><option value="Self">{locale === "hi" ? "स्वयं" : "Self"}</option><option value="Dad">{locale === "hi" ? "पिता" : "Dad"}</option><option value="Mom">{locale === "hi" ? "माता" : "Mom"}</option><option value="Spouse">{locale === "hi" ? "जीवनसाथी" : "Spouse"}</option><option value="Sibling">{locale === "hi" ? "भाई-बहन" : "Sibling"}</option><option value="Other family member">{locale === "hi" ? "परिवार का अन्य सदस्य" : "Other family member"}</option></select></label>
    <label className="auth-field"><span>{locale === "hi" ? "समय क्षेत्र" : "Time zone"}</span><input name="timeZone" required maxLength={80} defaultValue={profile?.time_zone || "Asia/Kolkata"} placeholder="Asia/Kolkata" /></label>
    <div className="profile-actions"><button className="auth-button" type="submit" disabled={pending}>{pending ? (locale === "hi" ? "सहेज रहे हैं…" : "Saving…") : (locale === "hi" ? "मरीज़ की प्रोफ़ाइल सहेजें" : "Save patient profile")}</button><span className="form-status" role="status">{state?.success || ""}</span></div>
    {state?.error && <p className="auth-error" role="alert">{trError(locale, state.error)}</p>}
  </form>;
}

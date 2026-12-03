import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/server";
import { getCareAccess } from "@/lib/care-access";
import { getAppUrl } from "@/lib/app-url";
import { getDatabase } from "@/lib/database";
import { inviteCaregiver, revokeMember, updateConsent } from "./actions";
import { getLocale } from "@/lib/i18n";
import { tr } from "@/lib/translations";
import { LanguageSwitcher } from "@/app/LanguageSwitcher";
import { ProfileSwitcher } from "@/app/care/ProfileSwitcher";
import type { HouseholdProfileRow } from "@/app/account/HouseholdProfiles";
import { InviteLinkActions } from "./InviteLinkActions";

export const dynamic = "force-dynamic";

const labels: Record<string, string> = {
  schedule: "Medicine names, prescribed doses, and times",
  confirmations: "Dose reports and who entered them",
  stock: "Estimated amount of medicine left",
  appointments: "Visit times, clinician, location, and notes",
  records: "Medical files, emergency contacts, and reviewed OCR text",
};
const descriptions: Record<string, string> = {
  schedule: "All joined family members can read each person’s medicine names, amounts, and daily times.",
  confirmations: "They can read dose reports and see who entered each one. Reports do not prove medicine was taken.",
  stock: "They can see the estimated amount left. Check it against the container.",
  appointments: "They can read the family’s visit dates, times, clinicians, places, and notes.",
  records: "They can open medical files, call listed emergency contacts, and view reviewed text for every family profile.",
};
const hiLabels: Record<string, string> = {
  schedule: "दवा के नाम, डॉक्टर द्वारा बताई खुराक और समय",
  confirmations: "खुराक रिपोर्ट और रिपोर्ट दर्ज करने वाला व्यक्ति",
  stock: "दवा की अनुमानित बची हुई मात्रा",
  appointments: "मुलाक़ात का समय, चिकित्सक, जगह और नोट्स",
  records: "चिकित्सा फ़ाइलें, आपातकालीन संपर्क और जाँचा हुआ OCR टेक्स्ट",
};
const hiDescriptions: Record<string, string> = {
  schedule: "परिवार के सभी जुड़े सदस्य हर व्यक्ति की दवा और समय देख सकते हैं।",
  confirmations: "वे रिपोर्ट और उसे दर्ज करने वाले का नाम देखेंगे। रिपोर्ट यह साबित नहीं करती कि दवा ली गई।",
  stock: "वे बची हुई मात्रा का अनुमान देखेंगे। डिब्बे की मात्रा से मिलान करें।",
  appointments: "वे परिवार की मुलाक़ात का समय, चिकित्सक, जगह और नोट्स देखेंगे।",
  records: "वे परिवार की चिकित्सा फ़ाइलें, आपातकालीन संपर्क और जाँचा हुआ टेक्स्ट देख सकेंगे।",
};

export default async function FamilyPage({ searchParams }: { searchParams: Promise<{ invite?: string; error?: string }> }) {
  const { data } = await auth.getSession();
  if (!data?.user) redirect("/auth/sign-in");
  const locale = await getLocale();
  const access = await getCareAccess();
  if (!access || access.role !== "owner") return <main className="page-shell"><section className="account-card"><h1>{locale === "hi" ? "परिवार की पहुँच खाता मालिक संभालता है" : "Family access is managed by the family account owner"}</h1><p>{locale === "hi" ? "आप परिवार की साझा देखभाल योजना खोल सकते हैं।" : "You can open the shared family care plan."}</p><Link href="/care">{locale === "hi" ? "देखभाल योजना खोलें" : "Open care plan"}</Link></section></main>;
  const sql = getDatabase();
  if (!sql) return <main className="page-shell"><p>{locale === "hi" ? "परिवार की पहुँच अभी नहीं खुल सकी। कनेक्शन जाँचकर फिर प्रयास करें।" : "Family access could not open right now. Check the connection and try again."}</p></main>;
  const [members, consents, params, householdProfiles] = await Promise.all([
    sql`SELECT DISTINCT ON (lower(invitee_email)) id::text, invitee_email, role, status, expires_at FROM public.care_group_members WHERE group_id=${access.groupId}::uuid ORDER BY lower(invitee_email), CASE status WHEN 'active' THEN 0 WHEN 'pending' THEN 1 ELSE 2 END, created_at DESC`,
    sql`SELECT scope FROM public.care_group_consents WHERE group_id=${access.groupId}::uuid AND household_profile_id=${access.profileId}::uuid AND allowed=true`,
    searchParams,
    sql`SELECT id::text,name,relationship,time_zone,is_primary FROM public.household_profiles WHERE household_user_id=${access.ownerId}::uuid ORDER BY is_primary DESC,created_at,id`,
  ]);
  const shareUrl = params.invite ? `${getAppUrl()}/accept-invitation?token=${encodeURIComponent(params.invite)}` : "";
  const activeScopes = consents.map((row) => String(row.scope)).filter((scope) => scope in labels);
  const pendingEmail = members.find((member) => String(member.status) === "pending")?.invitee_email;

  return <main className="page-shell">
    <header className="page-header"><Link className="brand" href="/">＋ tablet<span className="brand-light">time</span></Link><div className="user-menu"><LanguageSwitcher locale={locale}/><ProfileSwitcher profiles={householdProfiles as unknown as HouseholdProfileRow[]} selectedId={access.profileId} locale={locale}/><Link href="/care">{tr(locale, "Care plan")}</Link><Link href="/account">{locale === "hi" ? "परिवार की प्रोफ़ाइलें" : "Family profiles"}</Link></div></header>
    <div className="care-page-heading"><div><p className="eyebrow">{locale === "hi" ? "परिवार का निजी समूह" : "PRIVATE FAMILY SPACE"}</p><h1>{locale === "hi" ? "परिवार की पहुँच" : "Family access"}</h1><p>{locale === "hi" ? "हर आमंत्रित सदस्य जुड़ने के बाद सभी परिवार प्रोफ़ाइल और साझा स्वास्थ्य जानकारी देख सकता है।" : "Each invited person can see every family profile and the shared health information after joining."}</p></div></div>

    {shareUrl && <section className="care-panel"><h2>{locale === "hi" ? "आमंत्रण लिंक तैयार है" : "Invitation link is ready"}</h2><p>{locale === "hi" ? `यह लिंक ${pendingEmail || "आमंत्रित व्यक्ति"} को भेजें। लिंक सात दिनों में समाप्त होगा और केवल सत्यापित आमंत्रित ईमेल से स्वीकार होगा।` : `Send this link to ${pendingEmail || "the invited person"}. It expires in seven days and only works with the invited, verified email.`}</p><InviteLinkActions url={shareUrl} locale={locale}/><p><code>{shareUrl}</code></p></section>}
    {params.error && <p className="auth-error" role="alert">{locale === "hi" ? (params.error === "duplicate" ? "इस ईमेल का सदस्य या आमंत्रण पहले से मौजूद है।" : params.error === "invalid" ? "ईमेल और आमंत्रण की जानकारी जाँचकर फिर प्रयास करें।" : params.error === "database" ? "अभी बदलाव सहेजा नहीं जा सका। कनेक्शन जाँचकर फिर प्रयास करें।" : "अनुरोध पूरा नहीं हो सका। फिर प्रयास करें।") : (params.error === "duplicate" ? "This person is already in the family or has a pending invitation." : params.error === "invalid" ? "Check the email and invitation details, then try again." : params.error === "database" ? "We could not save this change. Check the connection and try again." : "We could not complete that request.")}</p>}

    <section className="care-panel"><h2>{locale === "hi" ? "मरीज़ या परिवार के सदस्य को जोड़ें" : "Invite a patient or family member"}</h2><p>{locale === "hi" ? "निजी लिंक बनेगा। वेबसाइट ईमेल नहीं भेजती, इसलिए लिंक व्यक्ति को भेजें। लिंक खोलकर सही ईमेल से साइन इन या खाता बनाएँ। जुड़ने के बाद वे सीधे परिवार डैशबोर्ड पर जाएँगे।" : "A private link will be created. This website does not send invitation emails, so share the link with them. They can open it, sign in or create an account with that email, and then go straight to the family dashboard."}</p><form action={inviteCaregiver} className="care-form"><label>{locale === "hi" ? "ईमेल" : "Email"}<input name="email" type="email" required /></label><label>{locale === "hi" ? "यह कौन है?" : "Who are you inviting?"}<select name="role"><option value="patient">{locale === "hi" ? "मरीज़ — मरीज़ डैशबोर्ड और अपने डिवाइस पर रिमाइंडर" : "Patient — patient dashboard and reminders on their device"}</option><option value="family_member">{locale === "hi" ? "परिवार का सदस्य" : "Family member"}</option><option value="secondary_caregiver">{locale === "hi" ? "परिवार मददगार" : "Family helper"}</option></select></label><button className="action-button">{locale === "hi" ? "आमंत्रण लिंक बनाएँ" : "Create invitation link"}</button></form></section>

    <section className="care-panel"><h2>{locale === "hi" ? "परिवार में कौन-सी जानकारी साझा होगी?" : "Information shared with joined family members"}</h2><p>{locale === "hi" ? "ये सेटिंग परिवार की सभी प्रोफ़ाइलों पर लागू होती हैं। केवल आमंत्रित और सत्यापित खाते ही पहुँच सकते हैं।" : "These choices apply to every profile in the family. Only invited accounts with verified email can access this information."}</p><form action={updateConsent} className="care-form">{Object.entries(labels).map(([scope, label]) => <label key={scope} className="consent-row"><input type="checkbox" name="scope" value={scope} defaultChecked={activeScopes.includes(scope)} /><span><strong>{locale === "hi" ? hiLabels[scope] : label}</strong><small>{locale === "hi" ? hiDescriptions[scope] : descriptions[scope]}</small></span></label>)}<button className="action-button">{locale === "hi" ? "परिवार साझाकरण सहेजें" : "Save family sharing choices"}</button></form><p className="care-disclaimer">{locale === "hi" ? "बदलाव सभी परिवार प्रोफ़ाइलों पर लागू होते हैं। सदस्य को हटाने से उसका परिवार की सभी जानकारी तक पहुँचना बंद होगा।" : "Changes apply to every family profile. Removing a member ends their access to the whole family space."}</p><p className="care-disclaimer">{locale === "hi" ? "खुराक रिपोर्ट वही दिखाती है जो किसी ने दर्ज किया; ऐप दवा लेना देख या पुष्टि नहीं कर सकता।" : "Dose reports show what a person entered; the app cannot observe or verify that medicine was taken."}</p></section>

    <section className="care-panel"><h2>{locale === "hi" ? "परिवार के सदस्य" : "People in this family"}</h2><p>{locale === "hi" ? "सक्रिय सदस्य सभी परिवार प्रोफ़ाइल की साझा जानकारी देख सकते हैं।" : "Active members can see shared information for all family profiles."}</p>{members.length ? members.map((member) => {
      const status = String(member.status);
      const role = String(member.role);
      const statusText = locale === "hi" ? (status === "active" ? "सक्रिय" : status === "revoked" ? "पहुँच बंद" : "आमंत्रण बाकी") : (status === "active" ? "Active" : status === "revoked" ? "Access revoked" : "Invitation pending");
      const roleText = locale === "hi" ? ({ patient: "मरीज़", family_member: "परिवार का सदस्य", secondary_caregiver: "परिवार मददगार" }[role] || "परिवार सदस्य") : ({ patient: "Patient", family_member: "Family member", secondary_caregiver: "Family helper" }[role] || "Family member");
      return <article className="care-medicine-card" key={String(member.id)}><div><h3>{String(member.invitee_email)}</h3><p>{roleText} · {statusText}</p>{status === "active" && <p className="care-disclaimer">{locale === "hi" ? "इस व्यक्ति को साझा की गई सभी परिवार प्रोफ़ाइलें उपलब्ध हैं।" : "This person can access shared information for every family profile."}</p>}</div>{status !== "revoked" && <form action={revokeMember}><input type="hidden" name="memberId" value={String(member.id)}/><button className="text-button">{locale === "hi" ? "परिवार से हटाएँ" : "Remove from family"}</button></form>}</article>;
    }) : <p>{locale === "hi" ? "अभी कोई आमंत्रण नहीं है।" : "No invitations yet."}</p>}</section>
  </main>;
}

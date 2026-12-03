import Link from "next/link";
import { auth } from "@/lib/auth/server";
import { signOut } from "@/app/auth/actions";
import { getCareAccess } from "@/lib/care-access";
import { getLocale } from "@/lib/i18n";
import { tr } from "@/lib/translations";
import { LanguageSwitcher } from "./LanguageSwitcher";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let session;
  try { ({ data: session } = await auth.getSession()); }
  catch { return <PublicHome />; }
  if (!session?.user) return <PublicHome />;
  const access = await getCareAccess();
  const locale = await getLocale();
  return <main className="page-shell">
    <header className="page-header"><Link className="brand" href="/"><span className="brand-mark" aria-hidden="true">t</span><span>tablet<span className="brand-light">time</span></span></Link><div className="user-menu"><LanguageSwitcher locale={locale}/><span>{locale === "hi" ? "साइन इन:" : "Signed in as"} {session.user.email}</span><form action={signOut}><button className="text-button" type="submit">{tr(locale, "Sign out")}</button></form></div></header>
    <section className="dashboard-card dashboard-welcome"><p className="eyebrow">{access?.role === "owner" ? (locale === "hi" ? "मरीज़ का डैशबोर्ड" : "PATIENT DASHBOARD") : access ? (locale === "hi" ? "परिवार मददगार डैशबोर्ड" : "FAMILY HELPER DASHBOARD") : (locale === "hi" ? "परिवार देखभाल डैशबोर्ड" : "FAMILY CARE DASHBOARD")}</p><h1>{tr(locale, "Welcome, ")}{session.user.name || String(session.user.email || "").split("@")[0]}</h1><p>{access?.role === "owner" ? (locale === "hi" ? "अपनी देखभाल योजना खुद चलाएँ या परिवार के मददगार से सहायता लें।" : "Manage your care yourself, or ask a trusted family helper to support you.") : access ? (locale === "hi" ? "मरीज़ की साझा देखभाल जानकारी देखें और जरूरत पड़ने पर मदद करें।" : "See the care information shared with you and help when needed.") : (locale === "hi" ? "शुरू करने के लिए मरीज़ की प्रोफ़ाइल बनाएँ।" : "Create a patient profile to get started.")}</p>
      {access?.role === "owner" ? <div className="dashboard-grid">
        <article className="dashboard-card"><p className="eyebrow">01 · TODAY</p><h2>{locale === "hi" ? "मेरी आज की देखभाल" : "I’ll manage my care"}</h2><p>{locale === "hi" ? "आज की दवाएँ, अपॉइंटमेंट और रिकॉर्ड एक जगह देखें।" : "Open today’s medicines, appointments, and records in your patient dashboard."}</p><Link className="action-button" href="/care">{locale === "hi" ? "आज की योजना खोलें" : "Open today’s care plan"}</Link></article>
        <article className="dashboard-card"><p className="eyebrow">02 · GET HELP</p><h2>{locale === "hi" ? "मुझे मदद चाहिए" : "I’d like help"}</h2><p>{locale === "hi" ? "ऐप का उपयोग समझें या किसी भरोसेमंद परिवार सदस्य को शामिल करें।" : "Ask the built-in guide how to use the app, or invite a trusted family advisor."}</p><div className="hero-actions"><Link className="action-button" href="/care#care-help-assistant">{locale === "hi" ? "आवाज़ या लिखकर पूछें" : "Ask the app guide"}</Link><Link className="quiet-link" href="/family">{locale === "hi" ? "परिवार का मददगार जोड़ें" : "Invite a family helper"}</Link></div></article>
        <article className="dashboard-card"><p className="eyebrow">03 · PROFILE</p><h2>{tr(locale, "Patient profile")}</h2><p>{locale === "hi" ? "अपना नाम और समय क्षेत्र बदलें। PIN लॉक की जरूरत नहीं है।" : "Update your name and time zone. No extra profile PIN is required."}</p><Link className="text-button" href="/account">{locale === "hi" ? "प्रोफ़ाइल सेटिंग" : "Profile settings"}</Link></article>
      </div> : access ? <div className="dashboard-grid"><article className="dashboard-card"><p className="eyebrow">01 · SHARED WITH YOU</p><h2>{tr(locale, "Connected care plan")}</h2><p>{locale === "hi" ? "मरीज़ की साझा अनुमति के अनुसार देखभाल योजना देखें और मदद करें।" : "Open the patient’s care plan and help with the parts they chose to share."}</p><Link className="action-button" href="/care">{tr(locale, "Open care plan")}</Link></article><article className="dashboard-card"><p className="eyebrow">02 · HELP</p><h2>{locale === "hi" ? "ऐप की मदद" : "Need help using the app?"}</h2><p>{locale === "hi" ? "सामान्य कामों के बारे में पूछें। दवा या बीमारी की सलाह के लिए डॉक्टर से पूछें।" : "Ask the built-in guide about app tasks. Ask a clinician about medicines or health."}</p><Link className="text-button" href="/care#care-help-assistant">{locale === "hi" ? "मदद खोलें" : "Open the app guide"}</Link></article></div> : <div className="dashboard-grid"><article className="dashboard-card"><p className="eyebrow">01 · GET STARTED</p><h2>{tr(locale, "Set up your patient profile")}</h2><p>{tr(locale, "Create a patient profile before using the care plan.")}</p><Link className="action-button" href="/account">{tr(locale, "Set up profile")}</Link></article></div>}
      <p className="care-footnote">{locale === "hi" ? "खुराक की रिपोर्ट वही बताती है जो किसी ने दर्ज किया है; यह दवा लेने की पुष्टि नहीं करती।" : "Dose reports show what someone recorded. They do not confirm that a medicine was taken."}</p>
    </section>
  </main>;
}

function PublicHome() {
  return <main className="marketing-page">
    <header className="marketing-nav"><Link className="brand" href="/"><span className="brand-mark" aria-hidden="true">t</span><span>tablet<span className="brand-light">time</span></span></Link><nav aria-label="Main navigation"><Link href="#how-it-works">How it works</Link><Link href="#care-tools">Care tools</Link><Link href="/terms">Terms</Link><Link href="/privacy">Privacy</Link></nav><div className="marketing-actions"><Link className="text-button" href="/auth/sign-in">Sign in</Link><Link className="action-button" href="/auth/sign-up">Create an account</Link></div></header>
    <section className="marketing-hero">
      <div className="hero-copy"><p className="eyebrow">FAMILY CARE, MADE CLEARER</p><h1>Everyday care,<br/>a little more together.</h1><p className="hero-description">Keep medicines, schedules, appointments, and trusted family members connected in one calm care space.</p><div className="hero-actions"><Link className="action-button" href="/auth/sign-up">Create your care space</Link><Link className="quiet-link" href="/auth/sign-in">I already have an account</Link></div><p className="hero-note">Designed for family coordination. Not an emergency or clinical monitoring service.</p></div>
      <div className="product-preview" aria-label="Sample Tablet Time care plan interface preview">
        <div className="preview-topline"><span className="preview-label">TODAY · CARE PLAN</span><span className="preview-date">Sample data</span></div>
        <div className="preview-patient"><div className="preview-initial" aria-hidden="true">M</div><div><strong>Maya’s care plan</strong><span>Wednesday · local time</span></div><span className="preview-day">TODAY</span></div>
        <div className="preview-rule"/>
        <div className="preview-dose"><time>8:00</time><div><strong>Morning medicine</strong><span>1 tablet · with breakfast</span></div><span className="preview-status">UP NEXT</span></div>
        <div className="preview-dose preview-dose-done"><time>12:30</time><div><strong>Midday medicine</strong><span>As directed in care plan</span></div><span className="preview-status">RECORDED</span></div>
        <div className="preview-bottom"><span>Schedule shown as entered by the care team</span><span className="preview-dot" aria-hidden="true"/></div>
      </div>
    </section>
    <section className="marketing-intro" id="how-it-works"><p className="eyebrow">A SHARED ROUTINE</p><h2>Less searching.<br/>More clarity for the day.</h2><p>Tablet Time gives patients a place to organize their care plan and decide what to share with family caregivers. Everyone can see the same schedule, while the patient stays in control of access.</p></section>
    <section className="marketing-tools" id="care-tools"><div className="tools-heading"><p className="eyebrow">ONE CARE SPACE</p><h2>Useful details,<br/>close at hand.</h2></div><div className="tools-list"><article><span>01</span><div><h3>Medication routine</h3><p>Keep instructions, dose times, reports, and stock together. A report records what a person entered; it does not verify ingestion.</p></div></article><article><span>02</span><div><h3>Family access by choice</h3><p>Invite caregivers and choose which parts of the care plan they can view. Revoke access when circumstances change.</p></div></article><article><span>03</span><div><h3>Records and appointments</h3><p>Store private files, review scanned text before saving, and keep upcoming visits in the patient’s local time.</p></div></article></div></section>
    <section className="marketing-close"><p className="eyebrow">A CLEARER PLACE TO START</p><h2>Make room for a steadier routine.</h2><Link className="action-button" href="/auth/sign-up">Create your care space</Link></section>
  </main>;
}

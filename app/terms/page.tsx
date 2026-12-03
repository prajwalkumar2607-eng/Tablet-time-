import Link from "next/link";

export const metadata = { title: "Terms of Service · Tablet Time", description: "Draft terms for the Tablet Time family care coordination app." };

export default function TermsPage() {
  return <main className="legal-page">
    <Link className="quiet-link" href="/">← Back to Tablet Time</Link>
    <p className="eyebrow">SERVICE INFORMATION · DRAFT</p><h1>Terms of Service</h1>
    <p className="legal-updated">Draft for review · December 2, 2026</p>
    <div className="legal-draft"><strong>Review required before launch.</strong> These draft terms describe the current application and are not legal advice. The operator’s legal name, address, governing law, support contact, and any required local terms have not been supplied. Have qualified counsel review and complete those details before public use.</div>
    <section><h2>What Tablet Time does</h2><p>Tablet Time is a family care coordination application. It can store a patient profile, medicines and schedules entered by users, dose reports, stock notes, appointments, caregiver sharing choices, emergency contact details, and uploaded medical files.</p><p>Dose reports reflect what a user recorded. The service does not observe or verify whether a medicine was taken, provide a diagnosis, prescribe treatment, or monitor a patient continuously.</p></section>
    <section><h2>Not for emergencies</h2><p>Tablet Time is not an emergency dispatch, alerting, or monitoring service. Do not rely on reminders, push notifications, activity history, or emergency contact links for urgent assistance. Contact local emergency services when immediate help is needed.</p></section>
    <section><h2>Your account and information</h2><p>You are responsible for protecting your sign-in credentials and for keeping account information accurate. Only add information you are authorized to manage. The family account owner creates profiles, invites people, chooses what the family space shares, and can revoke a member. An invited person must verify the invited email and accept the one-use link before they can see shared family information.</p></section>
    <section><h2>Availability and third-party services</h2><p>The application depends on hosting, authentication, database, object storage, email, and browser notification services. Availability and delivery may depend on those providers, device settings, network access, and deployment configuration. The operator has not yet supplied a public service commitment or support response target.</p></section>
    <section><h2>Use and changes</h2><p>Do not misuse the application, attempt unauthorized access, or upload unlawful content. The operator may update the service and these terms. A final version must state how material changes will be communicated and how users may close an account or request help; those procedures are not yet defined.</p></section>
    <section><h2>Operator details to complete</h2><p>Operator: <strong>[LEGAL BUSINESS NAME TO BE ADDED]</strong>. Contact: <strong>[SUPPORT EMAIL AND POSTAL ADDRESS TO BE ADDED]</strong>. Governing law and dispute process: <strong>[COUNSEL TO COMPLETE]</strong>.</p></section>
  </main>;
}

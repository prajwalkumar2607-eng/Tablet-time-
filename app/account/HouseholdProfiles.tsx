import { addHouseholdMember, selectHouseholdMember, updateHouseholdMember } from "./household-actions";
import { ProfileSelectButton } from "./ProfileSelectButton";
import type { Locale } from "@/lib/i18n";
import { trError } from "@/lib/translations";

export type HouseholdProfileRow = { id: string; name: string; relationship: string; time_zone: string; is_primary: boolean };

export function HouseholdProfiles({ profiles, selectedId, error = "", locale = "en" }: { profiles: HouseholdProfileRow[]; selectedId: string; error?: string; locale?: Locale }) {
  const hi = locale === "hi";
  const currentName = profiles.find((profile) => profile.id === selectedId)?.name || (hi ? "चुना व्यक्ति" : "the selected person");
  return <section className="account-card household-card" aria-labelledby="household-title">
    <p className="eyebrow">{hi ? "साझा परिवार खाता" : "SHARED FAMILY ACCOUNT"}</p>
    <h2 id="household-title">{hi ? "परिवार के लोगों की प्रोफ़ाइल" : "Family member profiles"}</h2>
    <p>{hi ? "सभी लोग एक ही साइन-इन का उपयोग कर सकते हैं। देखभाल योजना खोलने से पहले व्यक्ति चुनें। हर व्यक्ति की दवाएँ और स्वास्थ्य रिकॉर्ड अलग रहते हैं।" : "Everyone can use this one sign-in. Choose the person before opening their care plan. Each person has a separate schedule and health record."}</p>
    <div className="household-profile-list">{profiles.map((profile) => <form action={selectHouseholdMember} className="household-profile-row" key={profile.id}>
      <input type="hidden" name="profileId" value={profile.id}/>
      <div><strong>{profile.name}</strong><span>{profile.relationship} · {profile.time_zone}{profile.is_primary ? (hi ? " · मुख्य प्रोफ़ाइल" : " · Primary profile") : ""}</span></div>
      <ProfileSelectButton selected={selectedId === profile.id} label={selectedId === profile.id ? (hi ? "चुना गया" : "Selected") : (hi ? "प्रोफ़ाइल खोलें" : "Open profile")} targetName={profile.name} currentName={currentName} locale={locale}/>
    </form>)}</div>
    {profiles.filter((profile) => !profile.is_primary).map((profile) => <details className="household-edit" key={`edit-${profile.id}`}>
      <summary>{hi ? `${profile.name} की प्रोफ़ाइल बदलें` : `Edit ${profile.name} profile`}</summary>
      <form action={updateHouseholdMember} className="care-form"><input type="hidden" name="profileId" value={profile.id}/>
        <div className="care-form-grid">
          <label className="auth-field"><span>{hi ? "पूरा नाम" : "Full name"}</span><input name="name" required minLength={2} maxLength={80} defaultValue={profile.name}/></label>
          <label className="auth-field"><span>{hi ? "रिश्ता" : "Relationship"}</span><input name="relationship" maxLength={40} defaultValue={profile.relationship}/></label>
          <label className="auth-field"><span>{hi ? "समय क्षेत्र" : "Time zone"}</span><input name="timeZone" required maxLength={80} defaultValue={profile.time_zone}/></label>
        </div>
        <button className="text-button" type="submit">{hi ? "प्रोफ़ाइल सहेजें" : "Save profile"}</button>
      </form>
    </details>)}
    <form className="care-form household-add-form" action={addHouseholdMember}>
      <h3>{hi ? "परिवार का सदस्य जोड़ें" : "Add a family member"}</h3>
      <div className="care-form-grid">
        <label className="auth-field"><span>{hi ? "पूरा नाम" : "Full name"}</span><input name="name" minLength={2} maxLength={80} required placeholder={hi ? "जैसे, अम्मा" : "For example, Amma"}/></label>
        <label className="auth-field"><span>{hi ? "रिश्ता" : "Relationship"}</span><select name="relationship"><option>{hi ? "पिता" : "Dad"}</option><option>{hi ? "माता" : "Mom"}</option><option>{hi ? "जीवनसाथी" : "Spouse"}</option><option>{hi ? "भाई-बहन" : "Sibling"}</option><option value="Other family member">{hi ? "परिवार का अन्य सदस्य" : "Other family member"}</option></select></label>
        <label className="auth-field"><span>{hi ? "समय क्षेत्र" : "Time zone"}</span><input name="timeZone" defaultValue="Asia/Kolkata" maxLength={80} required/></label>
      </div>
      {error && <p className="auth-error" role="alert">{trError(locale, error)}</p>}
      <button type="submit" className="auth-button">{hi ? "प्रोफ़ाइल जोड़ें" : "Add profile"}</button>
    </form>
    <p className="care-disclaimer">{hi ? "परिवार का साझा साइन-इन चुनी गई प्रोफ़ाइल दिखाता है, लेकिन यह नहीं बता सकता कि किस सदस्य ने बटन दबाया। अपना फ़ोन साझा करते समय परिवार के सभी लोगों को इसकी जानकारी दें।" : "A shared family sign-in shows which profile is open, but cannot identify which family member tapped a button. Make sure everyone knows when the phone is being shared."}</p>
  </section>;
}

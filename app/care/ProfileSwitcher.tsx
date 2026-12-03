"use client";

import { selectHouseholdMember } from "@/app/account/household-actions";
import type { HouseholdProfileRow } from "@/app/account/HouseholdProfiles";
import type { Locale } from "@/lib/i18n";

export function ProfileSwitcher({ profiles, selectedId, locale="en" }: { profiles: HouseholdProfileRow[]; selectedId: string; locale?:Locale }) {
  if (profiles.length < 2) return null;
  const selectedName = profiles.find((profile) => profile.id === selectedId)?.name || "";
  return <form action={selectHouseholdMember} className="profile-switcher">
    <label><span>{locale==="hi"?`अभी खुली प्रोफ़ाइल: ${selectedName}`:`Care plan open for ${selectedName}`}</span><select name="profileId" defaultValue={selectedId} aria-label={locale==="hi"?"व्यक्ति चुनें":"Choose a person"} onChange={(event) => {
      const nextName = profiles.find((profile) => profile.id === event.currentTarget.value)?.name || "";
      const confirmed = window.confirm(locale === "hi"
        ? `क्या ${selectedName} की जगह ${nextName} की देखभाल योजना खोलें? आगे बढ़ने से पहले सही व्यक्ति का नाम जाँचें।`
        : `Open ${nextName}’s care plan instead of ${selectedName}’s? Check the person’s name before continuing.`);
      if (!confirmed) { event.currentTarget.value = selectedId; return; }
      try { window.localStorage.setItem("tablet-time-profile-switch", String(Date.now())); } catch { /* Switching profiles still works without cross-tab signaling. */ }
      event.currentTarget.form?.requestSubmit();
    }}>
      {profiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.name}</option>)}
    </select></label>
    <noscript><button className="text-button" type="submit">{locale==="hi"?"चुनी प्रोफ़ाइल खोलें":"Open selected profile"}</button></noscript>
  </form>;
}

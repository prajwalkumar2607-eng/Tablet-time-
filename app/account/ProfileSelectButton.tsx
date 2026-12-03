"use client";

export function ProfileSelectButton({ selected, label, targetName, currentName, locale="en" }: { selected: boolean; label: string; targetName: string; currentName: string; locale?: Locale }) {
  return <button type="submit" className="text-button" aria-current={selected ? "true" : undefined} onClick={(event) => {
    if (!selected) {
      const confirmed = window.confirm(locale === "hi"
        ? `क्या ${currentName} की जगह ${targetName} की देखभाल योजना खोलें? नाम जाँचकर आगे बढ़ें।`
        : `Open ${targetName}’s care plan instead of ${currentName}’s? Check the name before continuing.`);
      if (!confirmed) { event.preventDefault(); return; }
      try { window.localStorage.setItem("tablet-time-profile-switch", String(Date.now())); } catch { /* Profile selection still works without cross-tab signaling. */ }
    }
  }}>{label}</button>;
}
import type { Locale } from "@/lib/locales";


"use client";

import { stopSharingAll } from "./actions";
import type { Locale } from "@/lib/i18n";

export function StopSharingButton({ locale }: { locale: Locale }) {
  const hindi = locale === "hi";
  return <form action={stopSharingAll} onSubmit={(event) => {
    if (!window.confirm(hindi
      ? "क्या आप इस प्रोफ़ाइल की सारी साझा जानकारी बंद करना चाहते हैं? सभी देखभालकर्ताओं की पहुँच तुरंत हट जाएगी।"
      : "Stop sharing all details for this profile? All caregivers will lose access to this profile’s shared information immediately.")) event.preventDefault();
  }}>
    <button className="text-button stop-sharing-button" type="submit">{hindi ? "सभी जानकारी साझा करना बंद करें" : "Stop sharing all details"}</button>
  </form>;
}

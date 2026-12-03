"use client";

import { setLanguage } from "./actions";
import { languageOptions, type Locale } from "@/lib/locales";
import { tr } from "@/lib/translations";

export function LanguageSwitcher({ locale }: { locale: Locale }) {
  return <form action={setLanguage} className="language-switcher">
    <label htmlFor="tablet-time-language">{tr(locale, "Language")}</label>
    <select id="tablet-time-language" name="locale" defaultValue={locale} onChange={(event) => event.currentTarget.form?.requestSubmit()} aria-label={tr(locale, "Choose language")}>
      {languageOptions.map((option) => <option key={option.code} value={option.code}>{option.label}</option>)}
    </select>
    {locale !== "en" && <p className="language-coverage-note" role="note">{tr(locale, "Some screens are still in English. Ask someone you trust for help if a screen is unclear.")}</p>}
  </form>;
}

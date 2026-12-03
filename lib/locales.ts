export const locales = ["en", "hi", "as", "bn", "gu", "kn", "ks", "kok", "ml", "mr", "ne", "or", "pa", "sa", "ta", "te", "ur"] as const;
export type Locale = typeof locales[number];

export const languageOptions: Array<{ code: Locale; label: string; tag: string; direction: "ltr" | "rtl" }> = [
  { code: "en", label: "English", tag: "en-IN", direction: "ltr" },
  { code: "hi", label: "हिन्दी", tag: "hi-IN", direction: "ltr" },
  { code: "as", label: "অসমীয়া · Assamese", tag: "as-IN", direction: "ltr" },
  { code: "bn", label: "বাংলা · Bengali", tag: "bn-IN", direction: "ltr" },
  { code: "gu", label: "ગુજરાતી · Gujarati", tag: "gu-IN", direction: "ltr" },
  { code: "kn", label: "ಕನ್ನಡ · Kannada", tag: "kn-IN", direction: "ltr" },
  { code: "ks", label: "کٲشُر · Kashmiri", tag: "ks-Arab-IN", direction: "rtl" },
  { code: "kok", label: "कोंकणी · Konkani", tag: "kok-IN", direction: "ltr" },
  { code: "ml", label: "മലയാളം · Malayalam", tag: "ml-IN", direction: "ltr" },
  { code: "mr", label: "मराठी · Marathi", tag: "mr-IN", direction: "ltr" },
  { code: "ne", label: "नेपाली · Nepali", tag: "ne-IN", direction: "ltr" },
  { code: "or", label: "ଓଡ଼ିଆ · Odia", tag: "or-IN", direction: "ltr" },
  { code: "pa", label: "ਪੰਜਾਬੀ · Punjabi", tag: "pa-IN", direction: "ltr" },
  { code: "sa", label: "संस्कृतम् · Sanskrit", tag: "sa-IN", direction: "ltr" },
  { code: "ta", label: "தமிழ் · Tamil", tag: "ta-IN", direction: "ltr" },
  { code: "te", label: "తెలుగు · Telugu", tag: "te-IN", direction: "ltr" },
  { code: "ur", label: "اردو · Urdu", tag: "ur-IN", direction: "rtl" },
];

export function isLocale(value: string): value is Locale {
  return locales.includes(value as Locale);
}

export function getLanguageOption(locale: Locale) {
  return languageOptions.find((option) => option.code === locale) || languageOptions[0];
}

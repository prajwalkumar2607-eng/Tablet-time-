import { cookies } from "next/headers";
import { isLocale, type Locale } from "./locales";
export { getLanguageOption, isLocale, languageOptions, locales } from "./locales";
export type { Locale } from "./locales";

export async function getLocale(): Promise<Locale> {
  const value = (await cookies()).get("tablet-time-locale")?.value || "en";
  return isLocale(value) ? value : "en";
}

import type { Metadata } from "next";
import "./globals.css";
import "./care-help.css";
import { getLocale } from "@/lib/i18n";
import { getLanguageOption } from "@/lib/i18n";
import { LegalFooter } from "./LegalFooter";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Tablet Time · Family care",
  description: "A calmer way for families to coordinate everyday medication care.",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const locale = await getLocale();
  const language = getLanguageOption(locale);
  const preview = process.env.VERCEL_ENV !== "production";
  return <html lang={language.tag} dir={language.direction}><body>{preview && <aside className="preview-readiness" role="note">{locale === "hi" ? <>पूर्वावलोकन वातावरण। वास्तविक स्वास्थ्य डेटा उपयोग न करें। सेवा की शर्तें और गोपनीयता नीति समीक्षा के लिए प्रारूप हैं। <Link href="/terms">शर्तें</Link> · <Link href="/privacy">गोपनीयता</Link></> : <>Preview environment. Do not use real health data. Terms and Privacy are drafts pending review. <Link href="/terms">Terms</Link> · <Link href="/privacy">Privacy</Link></>}</aside>}{children}<LegalFooter /></body></html>;
}

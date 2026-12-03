"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { signInWithEmail, signUpWithEmail, type AuthActionState } from "./actions";
import { LanguageSwitcher } from "@/app/LanguageSwitcher";
import type { Locale } from "@/lib/i18n";
import { tr, trError } from "@/lib/translations";

export function AuthForm({ mode, returnTo = "/", locale = "en" }: { mode: "sign-in" | "sign-up"; returnTo?: string; locale?: Locale }) {
  const action = mode === "sign-up" ? signUpWithEmail : signInWithEmail;
  const [state, formAction, pending] = useActionState<AuthActionState, FormData>(action, null);
  const [speechMessage, setSpeechMessage] = useState("");
  const signingUp = mode === "sign-up";
  function speakSteps() {
    if (!("speechSynthesis" in window)) { setSpeechMessage(locale === "hi" ? "इस ब्राउज़र में निर्देश सुनना उपलब्ध नहीं है। परिवार का कोई भरोसेमंद सदस्य मदद कर सकता है।" : "Read aloud is not supported in this browser. Someone you trust can help you with these steps."); return; }
    window.speechSynthesis.cancel();
    const words = locale === "hi"
      ? signingUp ? "खाता बनाने के लिए अपना नाम, ईमेल पता और पासवर्ड भरें। पासवर्ड कम से कम 12 अक्षरों का होना चाहिए। फिर खाता बनाएँ दबाएँ। उसके बाद ईमेल सत्यापन कोड दर्ज करें। जरूरत हो तो परिवार के भरोसेमंद सदस्य से मदद लें।" : "साइन इन करने के लिए अपना ईमेल पता और पासवर्ड भरें, फिर साइन इन दबाएँ। पासवर्ड भूल गए हों तो पासवर्ड भूल गए लिंक खोलें। जरूरत हो तो परिवार के भरोसेमंद सदस्य से मदद लें।"
      : signingUp ? "To create an account, enter your name, email address, and a password with at least 12 characters. Then choose Create account. You will be asked to verify your email. Ask someone you trust in your family for help if you want it." : "To sign in, enter your email address and password, then choose Sign in. If you forgot your password, open the Forgot your password link. Ask someone you trust in your family for help if you want it.";
    const utterance = new SpeechSynthesisUtterance(words); utterance.lang = locale === "hi" ? "hi-IN" : "en-IN";
    utterance.onend = () => setSpeechMessage(""); window.speechSynthesis.speak(utterance);
    setSpeechMessage(locale === "hi" ? "निर्देश पढ़े जा रहे हैं।" : "Instructions are being read aloud.");
  }

  return <main className="auth-shell">
    <section className="auth-story" aria-label={locale === "hi" ? "Tablet Time के बारे में" : "About Tablet Time"}>
      <a className="brand" href="/"><span className="brand-mark" aria-hidden="true">+</span><span>tablet<span className="brand-light">time</span></span></a>
      <div className="story-copy"><p className="eyebrow">{locale === "hi" ? "देखभाल, साथ मिलकर" : "CARE, COORDINATED"}</p><h1>{locale === "hi" ? <>छोटी याद दिलाहट।<br />मन को अधिक सुकून।</> : <>Small reminders.<br />More peace of mind.</>}</h1><p>{locale === "hi" ? "मरीज़ की पसंद को केंद्र में रखते हुए परिवार को ज़रूरी देखभाल दिनचर्या से जोड़ें।" : "Keep a family care circle connected around the routines that matter, with patient choice at the center."}</p></div>
      <p className="trust-note">{locale === "hi" ? "आपका खाता Neon की Better Auth सेवा से प्रबंधित है। उत्पादन स्तर की गोपनीयता और सुरक्षा व्यवस्था पूरी होने तक नमूना जानकारी इस्तेमाल करें।" : "Your account is managed by Neon’s Better Auth service. Use sample information until your production privacy and security setup is complete."}</p>
    </section>
    <section className="auth-panel"><div className="auth-card"><LanguageSwitcher locale={locale}/>
      <p className="eyebrow">{locale === "hi" ? (signingUp ? "शुरू करें" : "वापसी पर स्वागत है") : signingUp ? "GET STARTED" : "WELCOME BACK"}</p>
      <h2>{locale === "hi" ? (signingUp ? "अपना खाता बनाएँ" : "Tablet Time में साइन इन करें") : signingUp ? "Create your account" : "Sign in to Tablet Time"}</h2>
      <p className="auth-subtitle">{locale === "hi" ? (signingUp ? "अपने परिवार की देखभाल के लिए सुरक्षित खाता बनाएँ।" : "अपने खाते से जुड़ा ईमेल और पासवर्ड इस्तेमाल करें।") : signingUp ? "Create a secure account for your family care space." : "Use the email and password linked to your account."}</p>
      <button className="text-button auth-read-help" type="button" onClick={speakSteps}>{locale === "hi" ? "खाता बनाने या साइन इन करने के निर्देश सुनें" : signingUp ? "Hear account setup instructions" : "Hear sign-in instructions"}</button>{speechMessage && <p className="sr-only" role="status">{speechMessage}</p>}
      <form className="auth-form" action={formAction}>
        <input type="hidden" name="returnTo" value={returnTo} />
        {signingUp && <label className="auth-field"><span>{locale === "hi" ? "आपका नाम" : "Your name"}</span><input name="name" autoComplete="name" required minLength={2} maxLength={80} placeholder="e.g. Maya Sharma" /></label>}
        <label className="auth-field"><span>{locale === "hi" ? "ईमेल पता" : "Email address"}</span><input name="email" type="email" autoComplete="email" required maxLength={254} placeholder="you@example.com" /></label>
        <label className="auth-field"><span>{locale === "hi" ? "पासवर्ड" : "Password"}</span><input name="password" type="password" autoComplete={signingUp ? "new-password" : "current-password"} required minLength={signingUp ? 12 : 1} maxLength={128} placeholder={locale === "hi" ? (signingUp ? "कम से कम 12 अक्षर" : "आपका पासवर्ड") : signingUp ? "At least 12 characters" : "Your password"} /></label>
        {state?.error && <p className="auth-error" role="alert">{trError(locale, state.error)}</p>}
        <button className="auth-button" type="submit" disabled={pending}>{pending ? (locale === "hi" ? "कृपया प्रतीक्षा करें…" : "Please wait…") : locale === "hi" ? signingUp ? "खाता बनाएँ" : "साइन इन" : signingUp ? "Create account" : "Sign in"}</button>
      </form>
      <p className="auth-switch">{locale === "hi" ? (signingUp ? "पहले से खाता है? " : "Tablet Time पर नए हैं? ") : signingUp ? "Already have an account? " : "New to Tablet Time? "}<Link href={`${signingUp ? "/auth/sign-in" : "/auth/sign-up"}${returnTo !== "/" ? `?returnTo=${encodeURIComponent(returnTo)}` : ""}`}>{locale === "hi" ? signingUp ? "साइन इन" : "खाता बनाएँ" : signingUp ? "Sign in" : "Create an account"}</Link></p>
      {!signingUp && <p className="auth-switch"><Link href="/auth/forgot-password">{locale === "hi" ? "पासवर्ड भूल गए?" : "Forgot your password?"}</Link> · <Link href={`/auth/verify-email?returnTo=${encodeURIComponent(returnTo)}`}>{locale === "hi" ? "ईमेल सत्यापित करें" : "Verify your email"}</Link></p>}
      {!signingUp && returnTo.startsWith("/accept-invitation") && <p className="auth-hint">Accepting an invitation? Sign in using the verified email address it was sent to.</p>}
    </div></section>
  </main>;
}

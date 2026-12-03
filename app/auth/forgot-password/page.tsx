import Link from "next/link";
import { PasswordResetForm } from "./PasswordResetForm";

export const metadata = { title: "Reset password · Tablet Time" };

export default function ForgotPasswordPage() {
  return <main className="auth-shell"><section className="auth-story"><Link className="brand" href="/"><span className="brand-mark" aria-hidden="true">t</span><span>tablet<span className="brand-light">time</span></span></Link><div className="story-copy"><p className="eyebrow">ACCOUNT ACCESS</p><h1>Let’s get you<br/>back to your care space.</h1><p>Use a one-time email code to choose a new password.</p></div><p className="trust-note">Reset codes are time-limited and subject to the email service’s rate limits.</p></section><section className="auth-panel"><div className="auth-card"><p className="eyebrow">PASSWORD RECOVERY</p><h2>Reset your password</h2><p className="auth-subtitle">Enter your account email. We’ll send a code if an account is registered with it.</p><PasswordResetForm /><p className="auth-switch"><Link href="/auth/sign-in">Back to sign in</Link></p></div></section></main>;
}

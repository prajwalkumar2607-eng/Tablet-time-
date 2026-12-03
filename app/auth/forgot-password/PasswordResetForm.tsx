"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth/client";

export function PasswordResetForm() {
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [sent, setSent] = useState(false);
  const [complete, setComplete] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function requestCode(event?: React.FormEvent<HTMLFormElement>) {
    event?.preventDefault(); setPending(true); setMessage("");
    try {
      const result = await authClient.forgetPassword.emailOtp({ email: email.trim().toLowerCase() });
      if (result.error) { setMessage("If an account uses this email, a reset code will be sent. Check the address and try again if you do not receive it."); setSent(true); return; }
      setSent(true); setMessage("If an account uses this email, a reset code will be sent. Check your inbox and spam folder.");
    } catch { setMessage("Password reset is temporarily unavailable. Please try again in a moment."); }
    finally { setPending(false); }
  }

  async function resetPassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setMessage("");
    if (password.length < 12 || password.length > 128) { setMessage("Use a password between 12 and 128 characters."); return; }
    if (password !== confirmPassword) { setMessage("The passwords do not match."); return; }
    setPending(true);
    try {
      const result = await authClient.emailOtp.resetPassword({ email: email.trim().toLowerCase(), otp: otp.trim(), password });
      if (result.error) { setMessage(result.error.message || "That code could not be verified. Request a new code and try again."); return; }
      setComplete(true); setMessage("Your password has been updated. You can now sign in.");
    } catch { setMessage("Password reset is temporarily unavailable. Please try again in a moment."); }
    finally { setPending(false); }
  }

  return <>
    {!sent && <form className="auth-form" onSubmit={requestCode}><label className="auth-field"><span>Email address</span><input type="email" autoComplete="email" maxLength={254} required value={email} onChange={event => setEmail(event.target.value)} /></label><button className="auth-button" disabled={pending}>{pending ? "Sending…" : "Send reset code"}</button></form>}
    {sent && !complete && <form className="auth-form" onSubmit={resetPassword}><label className="auth-field"><span>Email address</span><input type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} /></label><label className="auth-field"><span>Reset code</span><input value={otp} onChange={event => setOtp(event.target.value)} inputMode="numeric" autoComplete="one-time-code" minLength={6} maxLength={8} required /></label><label className="auth-field"><span>New password</span><input type="password" autoComplete="new-password" minLength={12} maxLength={128} required value={password} onChange={event => setPassword(event.target.value)} /><small>Use 12 to 128 characters.</small></label><label className="auth-field"><span>Confirm new password</span><input type="password" autoComplete="new-password" minLength={12} maxLength={128} required value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} /></label><button className="auth-button" disabled={pending}>{pending ? "Updating…" : "Set new password"}</button><button className="text-button" type="button" onClick={() => void requestCode()} disabled={pending}>Send a new code</button></form>}
    {message && <p className={complete ? "auth-success" : "auth-hint"} role="status">{message}</p>}
  </>;
}

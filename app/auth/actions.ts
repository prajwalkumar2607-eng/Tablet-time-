"use server";

import { auth } from "@/lib/auth/server";
import { redirect } from "next/navigation";

export type AuthActionState = { error: string } | null;
function safeReturnTo(value: FormDataEntryValue | null) { const path = String(value || "/"); return path.startsWith("/") && !path.startsWith("//") ? path : "/"; }

export async function signInWithEmail(_previousState: AuthActionState, formData: FormData): Promise<AuthActionState> {
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const password = String(formData.get("password") || "");
  const returnTo = safeReturnTo(formData.get("returnTo"));
  if (!email || !password) return { error: "Enter your email address and password." };
  try {
    const { error } = await auth.signIn.email({ email, password });
    // Keep provider and origin diagnostics out of the patient-facing UI.
    if (error) return { error: "We couldn’t sign you in. Check your email and password, then try again. If you forgot your password, choose Forgot password." };
  } catch {
    return { error: "Sign-in is temporarily unavailable. Try again in a moment." };
  }
  redirect(returnTo);
}

export async function signUpWithEmail(_previousState: AuthActionState, formData: FormData): Promise<AuthActionState> {
  const name = String(formData.get("name") || "").trim();
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const password = String(formData.get("password") || "");
  const returnTo = safeReturnTo(formData.get("returnTo"));
  if (name.length < 2 || name.length > 80) return { error: "Enter a name between 2 and 80 characters." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter a valid email address." };
  if (password.length < 12 || password.length > 128) return { error: "Use a password between 12 and 128 characters." };
  try {
    const { error } = await auth.signUp.email({ email, name, password });
    // Provider messages can contain setup details that are confusing or unsafe to expose.
    if (error) return { error: "We couldn’t create this account. Check the details. If you already have an account, sign in instead." };
  } catch {
    return { error: "Account creation is temporarily unavailable. Try again in a moment." };
  }
  redirect(`/auth/verify-email?email=${encodeURIComponent(email)}&returnTo=${encodeURIComponent(returnTo)}`);
}

export async function signOut() {
  const { error } = await auth.signOut();
  if (error) throw new Error("Sign-out failed. Please try again.");
  redirect("/auth/sign-in");
}

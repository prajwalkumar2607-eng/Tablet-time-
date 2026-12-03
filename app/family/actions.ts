"use server";

import { auth } from "@/lib/auth/server";
import { getCareAccess } from "@/lib/care-access";
import { getDatabase } from "@/lib/database";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

export async function inviteCaregiver(formData: FormData) {
  const { data } = await auth.getSession();
  if (!data?.user) redirect("/auth/sign-in");
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const role = String(formData.get("role") || "family_member");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !["family_member", "secondary_caregiver"].includes(role)) redirect("/family?error=invalid");
  const sql = getDatabase();
  if (!sql) redirect("/family?error=database");
  const access = await getCareAccess();
  if (!access || access.role !== "owner") redirect("/family?error=owner");
  const profile = await sql`SELECT 1 FROM public.household_profiles WHERE household_user_id = ${data.user.id}::uuid AND id=${access.profileId}::uuid LIMIT 1`;
  if (!profile.length) redirect("/family?error=owner");
  const group = await sql`INSERT INTO public.care_groups (owner_user_id) VALUES (${data.user.id}::uuid) ON CONFLICT (owner_user_id) DO UPDATE SET owner_user_id = EXCLUDED.owner_user_id RETURNING id`;
  const token = crypto.randomUUID() + crypto.randomUUID();
  const tokenHash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const hash = [...new Uint8Array(tokenHash)].map((v) => v.toString(16).padStart(2, "0")).join("");
  try {
    const access = await getCareAccess();
    if (!access || access.role !== "owner") redirect("/family?error=owner");
    await sql`INSERT INTO public.care_group_members (group_id, household_profile_id, invitee_email, invited_by, role, token_hash, expires_at)
      VALUES (${group[0].id}::uuid, ${access.profileId}::uuid, ${email}, ${data.user.id}::uuid, ${role}, ${hash}, now() + interval '7 days')`;
  } catch { redirect("/family?error=duplicate"); }
  redirect(`/family?invite=${encodeURIComponent(token)}`);
}

export async function updateConsent(formData: FormData) {
  const access = await getCareAccess();
  if (!access || access.role !== "owner") redirect("/family?error=owner");
  const sql = getDatabase();
  if (!sql) redirect("/family?error=database");
  const allowed = new Set(["schedule", "confirmations", "stock", "appointments", "records"]);
  const scopes = [...new Set(formData.getAll("scope").map(String))].filter((s) => allowed.has(s));
  const all = [...allowed];
  await sql.transaction(all.map((scope) => sql`INSERT INTO public.care_group_consents (group_id, household_profile_id, scope, allowed, updated_by)
    VALUES (${access.groupId}::uuid, ${access.profileId}::uuid, ${scope}, ${scopes.includes(scope)}, ${access.ownerId}::uuid)
    ON CONFLICT (group_id, household_profile_id, scope) DO UPDATE SET allowed = EXCLUDED.allowed, updated_by = EXCLUDED.updated_by, updated_at = now()`));
  revalidatePath("/family"); revalidatePath("/care");
}

export async function stopSharingAll() {
  const access = await getCareAccess();
  if (!access || access.role !== "owner") redirect("/family?error=owner");
  const sql = getDatabase();
  if (!sql) redirect("/family?error=database");
  const scopes = ["schedule", "confirmations", "stock", "appointments", "records"];
  await sql.transaction(scopes.map((scope) => sql`INSERT INTO public.care_group_consents (group_id, household_profile_id, scope, allowed, updated_by)
    VALUES (${access.groupId}::uuid, ${access.profileId}::uuid, ${scope}, false, ${access.ownerId}::uuid)
    ON CONFLICT (group_id, household_profile_id, scope) DO UPDATE SET allowed = false, updated_by = EXCLUDED.updated_by, updated_at = now()`));
  revalidatePath("/family");
  revalidatePath("/care");
}

export async function revokeMember(formData: FormData) {
  const access = await getCareAccess();
  if (!access || access.role !== "owner") redirect("/family?error=owner");
  const memberId = String(formData.get("memberId") || "");
  if (!/^[0-9a-f-]{36}$/i.test(memberId)) redirect("/family?error=invalid");
  const sql = getDatabase();
  if (!sql) redirect("/family?error=database");
  await sql`UPDATE public.care_group_members SET status = 'revoked', token_hash = NULL WHERE id = ${memberId}::uuid AND group_id = ${access.groupId}::uuid AND household_profile_id = ${access.profileId}::uuid`;
  revalidatePath("/family"); revalidatePath("/care");
}

export async function acceptInvitation(formData: FormData) {
  const { data } = await auth.getSession();
  if (!data?.user) redirect("/auth/sign-in");
  if (!data.user.emailVerified) redirect(`/auth/verify-email?email=${encodeURIComponent(String(data.user.email || ""))}&returnTo=${encodeURIComponent("/care")}`);
  const token = String(formData.get("token") || "");
  const hashBytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const hash = [...new Uint8Array(hashBytes)].map((v) => v.toString(16).padStart(2, "0")).join("");
  const sql = getDatabase();
  if (!sql) redirect("/accept-invitation?error=database");
  const email = String(data.user.email || "").toLowerCase();
  const rows = await sql`UPDATE public.care_group_members SET member_user_id = ${data.user.id}::uuid, status = 'active', token_hash = NULL, accepted_at = now()
    WHERE token_hash = ${hash} AND status = 'pending' AND expires_at > now() AND lower(invitee_email) = ${email} RETURNING id`;
  if (!rows.length) redirect("/accept-invitation?error=invalid");
  redirect("/care");
}

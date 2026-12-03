"use server";

import { auth } from "@/lib/auth/server";
import { getCareAccess } from "@/lib/care-access";
import { getDatabase } from "@/lib/database";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";

export async function inviteCaregiver(formData: FormData) {
  const { data } = await auth.getSession();
  if (!data?.user) redirect("/auth/sign-in");
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const role = String(formData.get("role") || "family_member");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !["patient", "family_member", "secondary_caregiver"].includes(role)) redirect("/family?error=invalid");
  const sql = getDatabase();
  if (!sql) redirect("/family?error=database");
  const access = await getCareAccess();
  if (!access || access.role !== "owner") redirect("/family?error=owner");
  const profile = await sql`SELECT 1 FROM public.household_profiles WHERE household_user_id = ${data.user.id}::uuid AND id=${access.profileId}::uuid LIMIT 1`;
  if (!profile.length) redirect("/family?error=owner");
  const group = await sql`INSERT INTO public.care_groups (owner_user_id) VALUES (${data.user.id}::uuid) ON CONFLICT (owner_user_id) DO UPDATE SET owner_user_id = EXCLUDED.owner_user_id RETURNING id`;
  const existing = await sql`SELECT 1 FROM public.care_group_members WHERE group_id=${group[0].id}::uuid AND lower(invitee_email)=${email} AND status IN ('pending','active') LIMIT 1`;
  if (existing.length) redirect("/family?error=duplicate");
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
  const profiles = await sql`SELECT id::text FROM public.household_profiles WHERE household_user_id=${access.ownerId}::uuid`;
  await sql.transaction(profiles.flatMap((profile) => all.map((scope) => sql`INSERT INTO public.care_group_consents (group_id, household_profile_id, scope, allowed, updated_by)
    VALUES (${access.groupId}::uuid, ${profile.id}::uuid, ${scope}, ${scopes.includes(scope)}, ${access.ownerId}::uuid)
    ON CONFLICT (group_id, household_profile_id, scope) DO UPDATE SET allowed = EXCLUDED.allowed, updated_by = EXCLUDED.updated_by, updated_at = now()`)));
  revalidatePath("/family"); revalidatePath("/care");
}

export async function stopSharingAll() {
  const access = await getCareAccess();
  if (!access || access.role !== "owner") redirect("/family?error=owner");
  const sql = getDatabase();
  if (!sql) redirect("/family?error=database");
  const scopes = ["schedule", "confirmations", "stock", "appointments", "records"];
  const profiles = await sql`SELECT id::text FROM public.household_profiles WHERE household_user_id=${access.ownerId}::uuid`;
  await sql.transaction(profiles.flatMap((profile) => scopes.map((scope) => sql`INSERT INTO public.care_group_consents (group_id, household_profile_id, scope, allowed, updated_by)
    VALUES (${access.groupId}::uuid, ${profile.id}::uuid, ${scope}, false, ${access.ownerId}::uuid)
    ON CONFLICT (group_id, household_profile_id, scope) DO UPDATE SET allowed = false, updated_by = EXCLUDED.updated_by, updated_at = now()`)));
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
  await sql`UPDATE public.care_group_members SET status = 'revoked', token_hash = NULL WHERE group_id = ${access.groupId}::uuid AND lower(invitee_email) = (SELECT lower(invitee_email) FROM public.care_group_members WHERE id=${memberId}::uuid AND group_id=${access.groupId}::uuid) AND status IN ('pending','active')`;
  revalidatePath("/family"); revalidatePath("/care");
}

export async function acceptInvitation(formData: FormData) {
  const { data } = await auth.getSession();
  if (!data?.user) redirect("/auth/sign-in");
  const token = String(formData.get("token") || "");
  if (!data.user.emailVerified) redirect(`/auth/verify-email?email=${encodeURIComponent(String(data.user.email || ""))}&returnTo=${encodeURIComponent(`/accept-invitation?token=${token}`)}`);
  const hashBytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const hash = [...new Uint8Array(hashBytes)].map((v) => v.toString(16).padStart(2, "0")).join("");
  const sql = getDatabase();
  if (!sql) redirect("/accept-invitation?error=database");
  const email = String(data.user.email || "").toLowerCase();
  const rows = await sql`WITH accepted AS (
      UPDATE public.care_group_members SET member_user_id = ${data.user.id}::uuid, status = 'active', accepted_at = now()
      WHERE token_hash = ${hash} AND status = 'pending' AND expires_at > now() AND lower(invitee_email) = ${email}
      RETURNING group_id, household_profile_id, invited_by, invitee_email, member_user_id, role, expires_at, accepted_at
    ), copied_members AS (
      INSERT INTO public.care_group_members(group_id, household_profile_id, invitee_email, invited_by, member_user_id, role, status, token_hash, expires_at, accepted_at)
      SELECT a.group_id, h.id, a.invitee_email, a.invited_by, a.member_user_id, a.role, 'active', NULL, a.expires_at, a.accepted_at
      FROM accepted a JOIN public.care_groups g ON g.id=a.group_id
      JOIN public.household_profiles h ON h.household_user_id=g.owner_user_id AND h.id<>a.household_profile_id
      ON CONFLICT (group_id, household_profile_id, lower(invitee_email)) WHERE status IN ('pending','active')
      DO UPDATE SET member_user_id=EXCLUDED.member_user_id, role=EXCLUDED.role, status='active', token_hash=NULL, accepted_at=EXCLUDED.accepted_at
      RETURNING id
    )
    INSERT INTO public.care_group_consents(group_id, household_profile_id, scope, allowed, updated_by)
    SELECT a.group_id, h.id, s.scope, true, a.invited_by
    FROM accepted a JOIN public.care_groups g ON g.id=a.group_id
    JOIN public.household_profiles h ON h.household_user_id=g.owner_user_id
    CROSS JOIN (VALUES ('schedule'),('confirmations'),('stock'),('appointments'),('records')) AS s(scope)
    ON CONFLICT (group_id, household_profile_id, scope) DO UPDATE SET allowed=true, updated_by=EXCLUDED.updated_by, updated_at=now()
    RETURNING household_profile_id`;
  if (!rows.length) {
    const [alreadyJoined] = await sql`SELECT 1 FROM public.care_group_members WHERE token_hash=${hash} AND member_user_id=${data.user.id}::uuid AND lower(invitee_email)=${email} AND status='active' LIMIT 1`;
    if (!alreadyJoined) redirect("/accept-invitation?error=invalid");
  }
  const [firstProfile] = await sql`SELECT h.id::text AS id FROM public.care_group_members m JOIN public.care_groups g ON g.id=m.group_id JOIN public.household_profiles h ON h.id=m.household_profile_id WHERE m.member_user_id=${data.user.id}::uuid AND m.status='active' ORDER BY h.is_primary DESC,h.created_at,h.id LIMIT 1`;
  if (firstProfile?.id) await (await cookies()).set("tablet-time-selected-profile", String(firstProfile.id), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 365 });
  redirect("/");
}

import "server-only";
import { auth } from "@/lib/auth/server";
import { getDatabase } from "@/lib/database";
import { cookies } from "next/headers";

export type CareAccess = { ownerId: string; groupId: string; role: "owner" | "family_member" | "secondary_caregiver"; scopes: Set<string>; profileId: string; profileName: string; timeZone: string };

export async function getCareAccess(): Promise<CareAccess | null> {
  const { data } = await auth.getSession();
  if (!data?.user) return null;
  const sql = getDatabase();
  if (!sql) return null;
  const ownProfile = await sql`SELECT user_id::text FROM public.patient_profiles WHERE user_id = ${data.user.id}::uuid LIMIT 1`;
  const selected = (await cookies()).get("tablet-time-selected-profile")?.value;
  const ownHouseholdProfiles = await sql`SELECT id::text, name, time_zone FROM public.household_profiles WHERE household_user_id = ${data.user.id}::uuid ORDER BY is_primary DESC, created_at, id`;
  const ownSelected = ownHouseholdProfiles.find((row) => String(row.id) === selected);
  if ((ownProfile.length || ownHouseholdProfiles.length) && (ownSelected || !selected)) {
    const profile = ownSelected || ownHouseholdProfiles[0];
    if (!profile) return null;
    const [group] = await sql`INSERT INTO public.care_groups (owner_user_id) VALUES (${data.user.id}::uuid) ON CONFLICT (owner_user_id) DO UPDATE SET owner_user_id = EXCLUDED.owner_user_id RETURNING id::text`;
    const consents = await sql`SELECT scope FROM public.care_group_consents WHERE group_id = ${group.id}::uuid AND household_profile_id=${profile.id}::uuid AND allowed = true`;
    return { ownerId: data.user.id, groupId: String(group.id), role: "owner", scopes: new Set(consents.map((c) => String(c.scope))), profileId: String(profile.id), profileName: String(profile.name), timeZone: String(profile.time_zone || "Asia/Kolkata") };
  }
  const membershipRows = await sql`SELECT g.owner_user_id::text AS owner_id, g.id::text AS group_id, m.role, h.id::text AS profile_id, h.name AS profile_name, h.time_zone
    FROM public.care_group_members m JOIN public.care_groups g ON g.id = m.group_id JOIN public.household_profiles h ON h.id=m.household_profile_id
    WHERE m.member_user_id = ${data.user.id}::uuid AND m.status = 'active' AND (${selected || null}::uuid IS NULL OR h.id=${selected || "00000000-0000-0000-0000-000000000000"}::uuid)
    ORDER BY m.created_at LIMIT 1`;
  const member = membershipRows[0] || (!selected ? (await sql`SELECT g.owner_user_id::text AS owner_id, g.id::text AS group_id, m.role, h.id::text AS profile_id, h.name AS profile_name, h.time_zone
    FROM public.care_group_members m JOIN public.care_groups g ON g.id=m.group_id JOIN public.household_profiles h ON h.id=m.household_profile_id
    WHERE m.member_user_id=${data.user.id}::uuid AND m.status='active' ORDER BY m.created_at LIMIT 1`)[0] : (!ownHouseholdProfiles.length ? (await sql`SELECT g.owner_user_id::text AS owner_id, g.id::text AS group_id, m.role, h.id::text AS profile_id, h.name AS profile_name, h.time_zone
    FROM public.care_group_members m JOIN public.care_groups g ON g.id=m.group_id JOIN public.household_profiles h ON h.id=m.household_profile_id
    WHERE m.member_user_id=${data.user.id}::uuid AND m.status='active' ORDER BY m.created_at LIMIT 1`)[0] : undefined));
  if (!member) return null;
  const consents = await sql`SELECT scope FROM public.care_group_consents WHERE group_id = ${member.group_id}::uuid AND household_profile_id=${member.profile_id}::uuid AND allowed = true`;
  return { ownerId: String(member.owner_id), groupId: String(member.group_id), role: member.role as CareAccess["role"], scopes: new Set(consents.map((c) => String(c.scope))), profileId: String(member.profile_id), profileName: String(member.profile_name), timeZone: String(member.time_zone || "Asia/Kolkata") };
}

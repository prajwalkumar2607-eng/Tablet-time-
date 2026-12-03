"use server";

import { auth } from "@/lib/auth/server";
import { getDatabase } from "@/lib/database";
import { revalidatePath } from "next/cache";

export type ProfileActionState = { error?: string; success?: string } | null;

export async function savePatientProfile(_previousState: ProfileActionState, formData: FormData): Promise<ProfileActionState> {
  const { data: session } = await auth.getSession();
  if (!session?.user) return { error: "Your session expired. Sign in again to save this profile." };

  const name = String(formData.get("name") || "").trim();
  const preferredName = String(formData.get("preferredName") || "").trim();
  const relationship = String(formData.get("relationship") || "").trim();
  const timeZone = String(formData.get("timeZone") || "").trim();
  const allowedRelationships = new Set(["Self", "Dad", "Mom", "Spouse", "Sibling", "Other family member"]);
  if (name.length < 2 || name.length > 80) return { error: "Enter a patient name between 2 and 80 characters." };
  if (preferredName.length > 40 || relationship.length > 40) return { error: "Preferred name and relationship must be 40 characters or fewer." };
  if (!allowedRelationships.has(relationship)) return { error: "Choose a relationship from the list." };
  if (timeZone.length > 80) return { error: "Time zone must be 80 characters or fewer." };
  try { new Intl.DateTimeFormat("en", { timeZone }); } catch { return { error: "Enter a valid time zone, such as Asia/Kolkata." }; }

  const sql = getDatabase();
  if (!sql) return { error: "We could not save this profile. Ask your family helper to check the connection and try again." };
  try {
    await sql`INSERT INTO public.patient_profiles (user_id, name, preferred_name, relationship, time_zone, updated_at)
      VALUES (${session.user.id}::uuid, ${name}, ${preferredName}, ${relationship || "Self"}, ${timeZone}, now())
      ON CONFLICT (user_id) DO UPDATE SET name = EXCLUDED.name, preferred_name = EXCLUDED.preferred_name,
      relationship = EXCLUDED.relationship, time_zone = EXCLUDED.time_zone, updated_at = now()`;
    const [existingHousehold] = await sql`SELECT id FROM public.household_profiles WHERE household_user_id = ${session.user.id}::uuid AND is_primary = true LIMIT 1`;
    if (existingHousehold) await sql`UPDATE public.household_profiles SET name=${name}, preferred_name=${preferredName}, relationship=${relationship}, time_zone=${timeZone}, updated_at=now() WHERE id=${existingHousehold.id}::uuid AND household_user_id=${session.user.id}::uuid`;
    else await sql`INSERT INTO public.household_profiles(household_user_id,name,preferred_name,relationship,time_zone,is_primary)
      VALUES (${session.user.id}::uuid,${name},${preferredName},${relationship},${timeZone},true)`;
  } catch {
    return { error: "We could not save this profile. Ask your family helper to check the connection and try again." };
  }
  revalidatePath("/account");
  return { success: "Patient profile saved securely to your account." };
}

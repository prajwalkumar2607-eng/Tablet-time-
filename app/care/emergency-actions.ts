"use server";

import { auth } from "@/lib/auth/server";
import { getCareAccess } from "@/lib/care-access";
import { getDatabase } from "@/lib/database";
import { revalidatePath } from "next/cache";

export type EmergencyContactInput = { name: string; relationship: string; phoneNumber: string };
export type EmergencyContactResult = { error?: string; success?: string };

async function getOwner() {
  const { data } = await auth.getSession();
  if (!data?.user) return null;
  const access = await getCareAccess();
  return access?.role === "owner" ? { ownerId: access.ownerId, profileId: access.profileId } : null;
}

function validateContact(input: EmergencyContactInput) {
  const name = String(input?.name || "").trim();
  const relationship = String(input?.relationship || "").trim();
  let phoneNumber = String(input?.phoneNumber || "").trim().replace(/[\s().-]/g, "");
  if (phoneNumber.startsWith("00")) phoneNumber = `+${phoneNumber.slice(2)}`;
  if (name.length < 2 || name.length > 80) return { error: "Enter a contact name from 2 to 80 characters." };
  if (relationship.length > 60) return { error: "Relationship must be 60 characters or fewer." };
  if (!/^\+[1-9][0-9]{6,14}$/.test(phoneNumber)) return { error: "Enter a full international number, such as +14155550123." };
  return { name, relationship, phoneNumber };
}

async function logContactChange(sql: ReturnType<typeof getDatabase>, ownerId: string, profileId: string, eventType: string) {
  if (!sql) return;
  try {
    await sql`INSERT INTO public.care_activity_events (patient_user_id, household_profile_id, actor_user_id, event_type, scope, metadata)
      VALUES (${ownerId}::uuid, ${profileId}::uuid, ${ownerId}::uuid, ${eventType}, 'owner', '{}'::jsonb)`;
  } catch { /* Activity logging is optional until migration 009 is applied. */ }
}

export async function addEmergencyContact(input: EmergencyContactInput): Promise<EmergencyContactResult> {
  const owner = await getOwner();
  if (!owner) return { error: "Only the patient can manage emergency contacts." };
  const { ownerId, profileId } = owner;
  const contact = validateContact(input);
  if ("error" in contact) return { error: contact.error };
  const sql = getDatabase();
  if (!sql) return { error: "We could not update emergency contacts. Ask your family helper to check the connection and try again." };
  try {
    const [count] = await sql`SELECT count(*)::int AS total FROM public.emergency_contacts WHERE patient_user_id = ${ownerId}::uuid AND household_profile_id=${profileId}::uuid`;
    if (Number(count.total) >= 10) return { error: "You can save up to 10 emergency contacts." };
    const makePrimary = Number(count.total) === 0;
    await sql`INSERT INTO public.emergency_contacts (patient_user_id, household_profile_id, name, relationship, phone_number, is_primary)
      VALUES (${ownerId}::uuid, ${profileId}::uuid, ${contact.name}, ${contact.relationship}, ${contact.phoneNumber}, ${makePrimary})`;
  } catch {
    return { error: "Could not save this contact. Check whether the phone number is already listed." };
  }
  await logContactChange(sql, ownerId, profileId, "emergency_contact_added");
  revalidatePath("/care");
  return { success: "Emergency contact saved." };
}

export async function updateEmergencyContact(id: string, input: EmergencyContactInput): Promise<EmergencyContactResult> {
  const owner = await getOwner();
  if (!owner) return { error: "Only the patient can manage emergency contacts." };
  const { ownerId, profileId } = owner;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: "That contact could not be found." };
  const contact = validateContact(input);
  if ("error" in contact) return { error: contact.error };
  const sql = getDatabase();
  if (!sql) return { error: "We could not update emergency contacts. Ask your family helper to check the connection and try again." };
  try {
    const updated = await sql`UPDATE public.emergency_contacts SET name = ${contact.name}, relationship = ${contact.relationship},
      phone_number = ${contact.phoneNumber}, updated_at = now() WHERE id = ${id}::uuid AND patient_user_id = ${ownerId}::uuid AND household_profile_id=${profileId}::uuid RETURNING id`;
    if (!updated.length) return { error: "That contact could not be found." };
  } catch { return { error: "Could not update this contact. Check whether the phone number is already listed." }; }
  await logContactChange(sql, ownerId, profileId, "emergency_contact_updated");
  revalidatePath("/care");
  return { success: "Emergency contact updated." };
}

export async function setPrimaryEmergencyContact(id: string): Promise<EmergencyContactResult> {
  const owner = await getOwner();
  if (!owner) return { error: "Only the patient can manage emergency contacts." };
  const { ownerId, profileId } = owner;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: "That contact could not be found." };
  const sql = getDatabase();
  if (!sql) return { error: "We could not update emergency contacts. Ask your family helper to check the connection and try again." };
  const target = await sql`SELECT id FROM public.emergency_contacts WHERE id = ${id}::uuid AND patient_user_id = ${ownerId}::uuid AND household_profile_id=${profileId}::uuid LIMIT 1`;
  if (!target.length) return { error: "That contact could not be found." };
  try {
    await sql.transaction([
      sql`UPDATE public.emergency_contacts SET is_primary = false WHERE patient_user_id = ${ownerId}::uuid AND household_profile_id=${profileId}::uuid AND is_primary = true`,
      sql`UPDATE public.emergency_contacts SET is_primary = true, updated_at = now() WHERE id = ${id}::uuid AND patient_user_id = ${ownerId}::uuid AND household_profile_id=${profileId}::uuid`,
    ]);
  } catch { return { error: "Could not change the primary contact." }; }
  await logContactChange(sql, ownerId, profileId, "emergency_contact_primary_changed");
  revalidatePath("/care");
  return { success: "Primary contact updated." };
}

export async function deleteEmergencyContact(id: string): Promise<EmergencyContactResult> {
  const owner = await getOwner();
  if (!owner) return { error: "Only the patient can manage emergency contacts." };
  const { ownerId, profileId } = owner;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: "That contact could not be found." };
  const sql = getDatabase();
  if (!sql) return { error: "We could not update emergency contacts. Ask your family helper to check the connection and try again." };
  try {
    const [target] = await sql`SELECT id FROM public.emergency_contacts WHERE id = ${id}::uuid AND patient_user_id = ${ownerId}::uuid AND household_profile_id=${profileId}::uuid LIMIT 1`;
    if (!target) return { error: "That contact could not be found." };
    await sql.transaction([
      sql`DELETE FROM public.emergency_contacts WHERE id = ${id}::uuid AND patient_user_id = ${ownerId}::uuid AND household_profile_id=${profileId}::uuid`,
      sql`UPDATE public.emergency_contacts SET is_primary = true, updated_at = now()
        WHERE patient_user_id = ${ownerId}::uuid AND household_profile_id=${profileId}::uuid AND NOT EXISTS (SELECT 1 FROM public.emergency_contacts WHERE patient_user_id = ${ownerId}::uuid AND household_profile_id=${profileId}::uuid AND is_primary = true)
          AND id = (SELECT id FROM public.emergency_contacts WHERE patient_user_id = ${ownerId}::uuid AND household_profile_id=${profileId}::uuid ORDER BY created_at, id LIMIT 1)`,
    ]);
  } catch { return { error: "Could not remove this contact." }; }
  await logContactChange(sql, ownerId, profileId, "emergency_contact_removed");
  revalidatePath("/care");
  return { success: "Emergency contact removed." };
}

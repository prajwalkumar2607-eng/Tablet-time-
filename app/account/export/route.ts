import { Buffer } from "node:buffer";
import { auth } from "@/lib/auth/server";
import { getDatabase } from "@/lib/database";
import { getStorageClient, MEDICAL_RECORDS_BUCKET } from "@/lib/storage";
import { GetObjectCommand } from "@aws-sdk/client-s3";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const maxArchiveBytes = 100 * 1024 * 1024;

const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});

function crc32(contents: Buffer) {
  let value = 0xffffffff;
  for (const byte of contents) value = crcTable[(value ^ byte) & 0xff] ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
}

function zipEntry(name: string, contents: Buffer, localOffset: number) {
  const filename = Buffer.from(name.replace(/[^\x20-\x7e]/g, "_"), "utf8");
  if (filename.length > 200 || contents.length > 0xffffffff || localOffset > 0xffffffff) throw new Error("Export item is too large.");
  const checksum = crc32(contents);
  const local = Buffer.alloc(30 + filename.length + contents.length);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6);
  local.writeUInt16LE(0, 8); local.writeUInt32LE(checksum, 14); local.writeUInt32LE(contents.length, 18); local.writeUInt32LE(contents.length, 22);
  local.writeUInt16LE(filename.length, 26); local.writeUInt16LE(0, 28); filename.copy(local, 30); contents.copy(local, 30 + filename.length);
  const central = Buffer.alloc(46 + filename.length);
  central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x0800, 8);
  central.writeUInt16LE(0, 10); central.writeUInt32LE(checksum, 16); central.writeUInt32LE(contents.length, 20); central.writeUInt32LE(contents.length, 24);
  central.writeUInt16LE(filename.length, 28); central.writeUInt32LE(localOffset, 42); filename.copy(central, 46);
  return { local, central };
}

function cleanFilename(value: unknown) {
  return String(value || "medical-record").normalize("NFKC").replace(/[\\/\u0000-\u001f\u007f]/g, "_").replace(/\.\./g, "_").slice(0, 64) || "medical-record";
}

export async function GET() {
  const { data } = await auth.getSession();
  if (!data?.user) return Response.json({ error: "Sign in to export this family account." }, { status: 401 });
  const sql = getDatabase();
  if (!sql) return Response.json({ error: "Account data is not available right now." }, { status: 503 });
  try {
    const [profiles, medicines, schedules, doses, stock, appointments, reminders, records, contacts, consents, members, activity] = await Promise.all([
      sql`SELECT id::text,name,preferred_name,relationship,time_zone,is_primary,created_at,updated_at FROM public.household_profiles WHERE household_user_id=${data.user.id}::uuid ORDER BY is_primary DESC,created_at,id`,
      sql`SELECT id::text,household_profile_id::text,name,prescribed_dose,instructions,active,stock_quantity,refill_threshold,units_per_dose,stock_unit,start_date,end_date,created_at,updated_at FROM public.medicines WHERE user_id=${data.user.id}::uuid ORDER BY created_at`,
      sql`SELECT s.id::text,s.household_profile_id::text,s.medicine_id::text,s.scheduled_time,s.created_at FROM public.medicine_schedules s JOIN public.medicines m ON m.id=s.medicine_id WHERE m.user_id=${data.user.id}::uuid ORDER BY s.scheduled_time`,
      sql`SELECT id::text,household_profile_id::text,medicine_id::text,scheduled_date,scheduled_time,status,reported_by::text,reported_by_label,reported_at,created_at FROM public.dose_events WHERE user_id=${data.user.id}::uuid ORDER BY scheduled_date,scheduled_time`,
      sql`SELECT id::text,household_profile_id::text,medicine_id::text,dose_event_id::text,previous_quantity,next_quantity,delta,transaction_type,reason,created_at FROM public.stock_transactions WHERE user_id=${data.user.id}::uuid ORDER BY created_at`,
      sql`SELECT id::text,household_profile_id::text,title,provider_name,location,notes,appointment_date,appointment_time,patient_time_zone,status,created_at,updated_at FROM public.appointments WHERE patient_user_id=${data.user.id}::uuid ORDER BY appointment_date,appointment_time`,
      sql`SELECT household_profile_id::text,enabled,lead_minutes,updated_at FROM public.medication_reminder_preferences WHERE patient_user_id=${data.user.id}::uuid`,
      sql`SELECT id::text,household_profile_id::text,created_by::text,record_type,label,original_filename,storage_key,content_type,file_size,extracted_text,created_at FROM public.medical_records WHERE patient_user_id=${data.user.id}::uuid ORDER BY created_at`,
      sql`SELECT id::text,household_profile_id::text,name,relationship,phone_number,is_primary,created_at,updated_at FROM public.emergency_contacts WHERE patient_user_id=${data.user.id}::uuid ORDER BY created_at`,
      sql`SELECT c.household_profile_id::text,c.scope,c.allowed,c.updated_at FROM public.care_group_consents c JOIN public.care_groups g ON g.id=c.group_id WHERE g.owner_user_id=${data.user.id}::uuid ORDER BY c.household_profile_id,c.scope`,
      sql`SELECT household_profile_id::text,invitee_email,role,status,accepted_at,created_at,expires_at FROM public.care_group_members WHERE invited_by=${data.user.id}::uuid ORDER BY created_at`,
      sql`SELECT household_profile_id::text,event_type,scope,metadata,created_at FROM public.care_activity_events WHERE patient_user_id=${data.user.id}::uuid ORDER BY created_at`,
    ]);
    const exportData = {
      format: "Tablet Time family data export",
      exportedAt: new Date().toISOString(),
      account: { id: data.user.id, email: data.user.email, name: data.user.name },
      profiles, medicines, medicineSchedules: schedules, doseReports: doses, stockHistory: stock,
      appointments, reminderPreferences: reminders, medicalRecords: records, emergencyContacts: contacts,
      caregiverSharing: consents, caregiverInvitations: members, activityTimeline: activity,
      note: "Profile PIN hashes, active sessions, push endpoint credentials, and authentication secrets are not included. Uploaded medical files are included separately in the records/ folder.",
    };
    if (records.length > 65530) return Response.json({ error: "This account has too many files for one export. Download the medical files separately from the care plan." }, { status: 413 });
    const entries = [zipEntry("tablet-time-export.json", Buffer.from(JSON.stringify(exportData, null, 2), "utf8"), 0)];
    let total = entries[0].local.length;
    const profileNames = new Map(profiles.map((profile) => [String(profile.id), cleanFilename(profile.name)]));
    for (const record of records) {
      const result = await getStorageClient().send(new GetObjectCommand({ Bucket: MEDICAL_RECORDS_BUCKET, Key: String(record.storage_key) }));
      const file = Buffer.from(await result.Body!.transformToByteArray());
      const path = `records/${profileNames.get(String(record.household_profile_id)) || "profile"}/${String(record.id).slice(0, 8)}-${cleanFilename(record.original_filename)}`;
      const entry = zipEntry(path, file, total);
      total += entry.local.length;
      if (total > maxArchiveBytes) return Response.json({ error: "This export is larger than 100 MB. Download the medical files separately from the care plan." }, { status: 413 });
      entries.push(entry);
    }
    const centralDirectory = Buffer.concat(entries.map((entry) => entry.central));
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
    end.writeUInt32LE(centralDirectory.length, 12); end.writeUInt32LE(total, 16); end.writeUInt16LE(0, 20);
    const archive = Buffer.concat([...entries.map((entry) => entry.local), centralDirectory, end]);
    return new Response(archive, { headers: { "content-type": "application/zip", "content-disposition": 'attachment; filename="tablet-time-family-export.zip"', "cache-control": "private, no-store", "content-length": String(archive.length) } });
  } catch {
    return Response.json({ error: "The export could not be prepared. Check the connection and try again." }, { status: 500 });
  }
}

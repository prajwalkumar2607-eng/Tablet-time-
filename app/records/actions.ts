"use server";

import { DeleteObjectCommand, GetBucketCorsCommand, GetObjectCommand, HeadObjectCommand, PutBucketCorsCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { auth } from "@/lib/auth/server";
import { getCareAccess } from "@/lib/care-access";
import { getDatabase } from "@/lib/database";
import { getStorageClient, MEDICAL_RECORDS_BUCKET } from "@/lib/storage";
import { getAppUrl } from "@/lib/app-url";
import { revalidatePath } from "next/cache";
import type { CORSRule } from "@aws-sdk/client-s3";

const allowedContentTypes = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);
const maxFileSize = 10 * 1024 * 1024;
const validRecordTypes = new Set(["prescription", "lab_result", "visit_summary", "other"]);

function safeFileName(value: string) {
  return value.normalize("NFKC").replace(/[\\/\u0000-\u001f\u007f]/g, "_").trim().slice(0, 180) || "medical-record";
}

async function currentRecordAccess() {
  const { data } = await auth.getSession();
  if (!data?.user) return null;
  const access = await getCareAccess();
  if (!access) return null;
  const canRead = access.role === "owner" || access.scopes.has("records");
  return { userId: data.user.id, access, canRead };
}

export async function beginRecordUpload(formData: FormData): Promise<{ error?: string; uploadUrl?: string; key?: string; recordId?: string; contentType?: string }> {
  const current = await currentRecordAccess();
  if (!current || current.access.role !== "owner") return { error: "Only the patient can upload records." };
  if (!String(formData.get("filename") || "").trim()) return { error: "Choose a file with a name." };
  const contentType = String(formData.get("contentType") || "").toLowerCase();
  const size = Number(formData.get("size"));
  if (!allowedContentTypes.has(contentType) || !Number.isSafeInteger(size) || size < 1 || size > maxFileSize) return { error: "Choose a PDF, JPG, PNG, or WebP file up to 10 MB." };
  try {
    const recordId = crypto.randomUUID();
    const key = `${current.access.profileId}/${recordId}`;
    const client = getStorageClient();
    const allowedOrigins = ["http://localhost:3000", getAppUrl()];
    let existingRules: CORSRule[] = [];
    try {
      const currentCors = await client.send(new GetBucketCorsCommand({ Bucket: MEDICAL_RECORDS_BUCKET }));
      existingRules = currentCors.CORSRules || [];
    } catch (error) {
      const name = typeof error === "object" && error && "name" in error ? String(error.name) : "";
      if (name !== "NoSuchCORSConfiguration") throw error;
    }
    const uploadCorsAlreadyAllowed = existingRules.some((rule) =>
      rule.AllowedMethods?.includes("PUT") &&
      allowedOrigins.every((origin) => rule.AllowedOrigins?.includes(origin)) &&
      rule.AllowedHeaders?.some((header) => header === "*" || header.toLowerCase() === "content-type")
    );
    if (!uploadCorsAlreadyAllowed) {
      await client.send(new PutBucketCorsCommand({ Bucket: MEDICAL_RECORDS_BUCKET, CORSConfiguration: { CORSRules: [...existingRules, { AllowedOrigins: allowedOrigins, AllowedMethods: ["PUT"], AllowedHeaders: ["content-type"], ExposeHeaders: ["ETag"], MaxAgeSeconds: 3600 }] } }));
    }
    const uploadUrl = await getSignedUrl(client, new PutObjectCommand({ Bucket: MEDICAL_RECORDS_BUCKET, Key: key, ContentType: contentType }), { expiresIn: 120 });
    return { uploadUrl, key, recordId, contentType };
  } catch {
    return { error: "We could not prepare the file upload. Ask your family helper to check this and try again." };
  }
}

export async function completeRecordUpload(formData: FormData): Promise<{ error?: string; success?: boolean }> {
  const current = await currentRecordAccess();
  if (!current || current.access.role !== "owner") return { error: "Only the patient can upload records." };
  const recordId = String(formData.get("recordId") || "");
  const key = String(formData.get("key") || "");
  const contentType = String(formData.get("contentType") || "").toLowerCase();
  const filename = safeFileName(String(formData.get("filename") || ""));
  const label = String(formData.get("label") || "").trim();
  const extractedText = String(formData.get("extractedText") || "").replace(/\u0000/g, "").slice(0, 10000);
  const recordType = String(formData.get("recordType") || "other");
  if (!/^[0-9a-f-]{36}$/i.test(recordId) || key !== `${current.access.profileId}/${recordId}` || !allowedContentTypes.has(contentType) || !validRecordTypes.has(recordType) || label.length < 1 || label.length > 120) return { error: "The record details are invalid. Please upload again." };
  const sql = getDatabase();
  if (!sql) return { error: "We could not save this record. Ask your family helper to check the connection and try again." };
  try {
    const head = await getStorageClient().send(new HeadObjectCommand({ Bucket: MEDICAL_RECORDS_BUCKET, Key: key }));
    const size = Number(head.ContentLength || 0);
    if (size < 1 || size > maxFileSize || head.ContentType !== contentType) {
      await getStorageClient().send(new DeleteObjectCommand({ Bucket: MEDICAL_RECORDS_BUCKET, Key: key }));
      return { error: "The uploaded file did not pass validation. Please try again." };
    }
    const partial = await getStorageClient().send(new GetObjectCommand({ Bucket: MEDICAL_RECORDS_BUCKET, Key: key, Range: "bytes=0-1023" }));
    const signature = await partial.Body?.transformToByteArray();
    if (!signature || !matchesFileSignature(contentType, signature)) {
      await getStorageClient().send(new DeleteObjectCommand({ Bucket: MEDICAL_RECORDS_BUCKET, Key: key }));
      return { error: "That file does not match its selected type. Choose a valid PDF or image." };
    }
    await sql.transaction([
      sql`INSERT INTO public.medical_records (id, patient_user_id, household_profile_id, created_by, record_type, label, original_filename, storage_key, content_type, file_size, extracted_text)
        VALUES (${recordId}::uuid, ${current.access.ownerId}::uuid, ${current.access.profileId}::uuid, ${current.userId}::uuid, ${recordType}, ${label}, ${filename}, ${key}, ${contentType}, ${size}, ${extractedText})`,
      sql`INSERT INTO public.medical_record_access_log (patient_user_id, household_profile_id, record_id, actor_user_id, action)
        VALUES (${current.access.ownerId}::uuid, ${current.access.profileId}::uuid, ${recordId}::uuid, ${current.userId}::uuid, 'uploaded')`,
    ]);
  } catch {
    try { await getStorageClient().send(new DeleteObjectCommand({ Bucket: MEDICAL_RECORDS_BUCKET, Key: key })); } catch { /* Keep the original upload error for the user. */ }
    return { error: "We could not save this record. Ask your family helper to check the connection and try again." };
  }
  revalidatePath("/care");
  return { success: true };
}

function matchesFileSignature(contentType: string, bytes: Uint8Array) {
  if (contentType === "application/pdf") return new TextDecoder().decode(bytes.slice(0, 1024)).includes("%PDF-");
  if (contentType === "image/png") return bytes.length >= 8 && bytes[0] === 0x89 && new TextDecoder().decode(bytes.slice(1, 4)) === "PNG";
  if (contentType === "image/jpeg") return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (contentType === "image/webp") return bytes.length >= 12 && new TextDecoder().decode(bytes.slice(0, 4)) === "RIFF" && new TextDecoder().decode(bytes.slice(8, 12)) === "WEBP";
  return false;
}

export async function createMedicalRecordDownload(recordId: string): Promise<{ error?: string; url?: string }> {
  const current = await currentRecordAccess();
  if (!current || !current.canRead) return { error: "You do not have permission to view these records." };
  if (!/^[0-9a-f-]{36}$/i.test(recordId)) return { error: "That record is unavailable." };
  const sql = getDatabase();
  if (!sql) return { error: "We could not open this record. Ask your family helper to check the connection and try again." };
  try {
    const [record] = await sql`SELECT storage_key, original_filename FROM public.medical_records WHERE id = ${recordId}::uuid AND patient_user_id = ${current.access.ownerId}::uuid AND household_profile_id=${current.access.profileId}::uuid LIMIT 1`;
    if (!record) return { error: "That record is unavailable." };
    const filename = safeFileName(String(record.original_filename));
    const url = await getSignedUrl(getStorageClient(), new GetObjectCommand({
      Bucket: MEDICAL_RECORDS_BUCKET,
      Key: String(record.storage_key),
      ResponseContentDisposition: `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
    }), { expiresIn: 60 });
    await sql`INSERT INTO public.medical_record_access_log (patient_user_id, household_profile_id, record_id, actor_user_id, action)
      VALUES (${current.access.ownerId}::uuid, ${current.access.profileId}::uuid, ${recordId}::uuid, ${current.userId}::uuid, 'download_link_created')`;
    return { url };
  } catch {
    return { error: "We could not create a private download link. Try again." };
  }
}

export async function deleteMedicalRecord(recordId: string): Promise<{ error?: string; success?: boolean }> {
  const current = await currentRecordAccess();
  if (!current || current.access.role !== "owner") return { error: "Only the patient can delete a record." };
  if (!/^[0-9a-f-]{36}$/i.test(recordId)) return { error: "That record is unavailable." };
  const sql = getDatabase();
  if (!sql) return { error: "We could not delete this record. Ask your family helper to check the connection and try again." };
  try {
    const [record] = await sql`SELECT storage_key FROM public.medical_records WHERE id = ${recordId}::uuid AND patient_user_id = ${current.access.ownerId}::uuid AND household_profile_id=${current.access.profileId}::uuid LIMIT 1`;
    if (!record) return { error: "That record is unavailable." };
    await getStorageClient().send(new DeleteObjectCommand({ Bucket: MEDICAL_RECORDS_BUCKET, Key: String(record.storage_key) }));
    await sql.transaction([
      sql`INSERT INTO public.medical_record_access_log (patient_user_id, household_profile_id, record_id, actor_user_id, action)
        VALUES (${current.access.ownerId}::uuid, ${current.access.profileId}::uuid, ${recordId}::uuid, ${current.userId}::uuid, 'deleted')`,
      sql`DELETE FROM public.medical_records WHERE id = ${recordId}::uuid AND patient_user_id = ${current.access.ownerId}::uuid AND household_profile_id=${current.access.profileId}::uuid`,
    ]);
  } catch {
    return { error: "The record could not be deleted. Try again." };
  }
  revalidatePath("/care");
  return { success: true };
}

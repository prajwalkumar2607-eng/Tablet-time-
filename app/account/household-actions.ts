"use server";

import { auth } from "@/lib/auth/server";
import { getCareAccess } from "@/lib/care-access";
import { getDatabase } from "@/lib/database";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

export async function addHouseholdMember(formData: FormData) {
  const { data } = await auth.getSession();
  if (!data?.user) redirect("/auth/sign-in");
  const name = String(formData.get("name") || "").trim();
  const relationship = String(formData.get("relationship") || "Other family member");
  const timeZone = String(formData.get("timeZone") || "Asia/Kolkata").trim();
  if (name.length < 2 || name.length > 80) redirect("/account?householdError=name");
  if (relationship.length > 40 || timeZone.length > 80) redirect("/account?householdError=details");
  try { new Intl.DateTimeFormat("en", { timeZone }); } catch { redirect("/account?householdError=timezone"); }
  const sql = getDatabase();
  if (!sql) redirect("/account?householdError=database");
  const [count] = await sql`SELECT count(*)::int AS total FROM public.household_profiles WHERE household_user_id = ${data.user.id}::uuid`;
  if (Number(count?.total || 0) >= 12) redirect("/account?householdError=limit");
  const [row] = await sql`INSERT INTO public.household_profiles(household_user_id,name,relationship,time_zone,is_primary)
    VALUES (${data.user.id}::uuid,${name},${relationship},${timeZone},false) RETURNING id::text`;
  await (await cookies()).set("tablet-time-selected-profile", String(row.id), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 365 });
  revalidatePath("/care"); revalidatePath("/account");
}

export async function updateHouseholdMember(formData: FormData) {
  const { data } = await auth.getSession(); if (!data?.user) redirect("/auth/sign-in");
  const access=await getCareAccess(); if(!access||access.role!=="owner") redirect("/account?householdError=owner");
  const id=String(formData.get("profileId")||""); const name=String(formData.get("name")||"").trim(); const relationship=String(formData.get("relationship")||"").trim(); const timeZone=String(formData.get("timeZone")||"").trim();
  if(!/^[0-9a-f-]{36}$/i.test(id)||name.length<2||name.length>80||relationship.length>40||timeZone.length>80) redirect("/account?householdError=details");
  try{new Intl.DateTimeFormat("en",{timeZone});}catch{redirect("/account?householdError=timezone");}
  const sql=getDatabase(); if(!sql) redirect("/account?householdError=database");
  const rows=await sql`UPDATE public.household_profiles SET name=${name},relationship=${relationship},time_zone=${timeZone},updated_at=now()
    WHERE id=${id}::uuid AND household_user_id=${data.user.id}::uuid RETURNING is_primary`;
  if(!rows.length) redirect("/account?householdError=profile");
  if(rows[0].is_primary) await sql`UPDATE public.patient_profiles SET name=${name},relationship=${relationship},time_zone=${timeZone},updated_at=now() WHERE user_id=${data.user.id}::uuid`;
  revalidatePath("/account"); revalidatePath("/care");
}

export async function selectHouseholdMember(formData: FormData) {
  const { data } = await auth.getSession();
  if (!data?.user) redirect("/auth/sign-in");
  const id = String(formData.get("profileId") || "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect("/care");
  const sql = getDatabase();
  if (!sql) redirect("/account");
  const owned = await sql`SELECT id::text FROM public.household_profiles WHERE id=${id}::uuid AND household_user_id=${data.user.id}::uuid LIMIT 1`;
  const allowed = owned.length ? owned : await sql`SELECT h.id::text FROM public.household_profiles h JOIN public.care_group_members m ON m.household_profile_id=h.id
      WHERE h.id=${id}::uuid AND m.member_user_id=${data.user.id}::uuid AND m.status='active' LIMIT 1`;
  if (!allowed.length) redirect("/care");
  await (await cookies()).set("tablet-time-selected-profile", id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 365 });
  revalidatePath("/care");
  redirect("/care");
}

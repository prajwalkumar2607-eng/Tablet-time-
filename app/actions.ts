"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { isLocale } from "@/lib/locales";

export async function setLanguage(formData: FormData) {
  const value = String(formData.get("locale") || "en");
  const locale = isLocale(value) ? value : "en";
  (await cookies()).set("tablet-time-locale", locale, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 365 });
  revalidatePath("/", "layout");
}

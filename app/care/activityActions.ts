"use server";

import { auth } from "@/lib/auth/server";
import { getCareAccess } from "@/lib/care-access";
import { loadActivityPage, type ActivityCursor } from "@/lib/activity";
import { getLocale } from "@/lib/i18n";

export async function loadMoreActivity(cursor: ActivityCursor) {
  const { data } = await auth.getSession();
  if (!data?.user || !cursor || typeof cursor.id !== "string" || typeof cursor.created_at !== "string" || !/^[0-9a-f-]{36}$/i.test(cursor.id) || cursor.created_at.length > 60 || !Number.isFinite(Date.parse(cursor.created_at))) {
    return { events: [], hasMore: false, error: "Sign in again to view care activity." };
  }
  const access = await getCareAccess();
  if (!access) return { events: [], hasMore: false, error: "This care activity is unavailable." };
  try {
    return await loadActivityPage(access.ownerId, access, await getLocale(), cursor);
  } catch {
    return { events: [], hasMore: false, error: "Could not load older activity. Try again." };
  }
}

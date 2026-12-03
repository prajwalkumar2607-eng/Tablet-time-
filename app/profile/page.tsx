import { redirect } from "next/navigation";

// Kept as a compatibility route for old bookmarks. Profile PIN locks have been
// removed, so this page returns signed-in users to the main dashboard.
export default function LegacyProfileLockPage() {
  redirect("/");
}

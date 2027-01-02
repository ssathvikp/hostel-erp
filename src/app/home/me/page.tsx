import { redirect } from "next/navigation";

import { signedInHome } from "@/features/resident-accounts/session";

export const dynamic = "force-dynamic";

/** The page of whoever is signed in here. Notifications open it, as they cannot hold the key. */
export default async function MyHomePage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string | string[] }>;
}) {
  const { view } = await searchParams;
  const home = await signedInHome();
  if (!home) redirect("/resident");
  redirect(typeof view === "string" ? `${home}?view=${encodeURIComponent(view)}` : home);
}

import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { ResidentDoor } from "@/features/resident-accounts/components/ResidentDoor";
import { ResidentSignInForm } from "@/features/resident-accounts/components/ResidentSignInForms";
import { signedInHome } from "@/features/resident-accounts/session";
import { translator } from "@/features/resident-home/i18n";
import { getLanguage } from "@/features/resident-home/i18n/server";

export const metadata: Metadata = {
  title: "Resident sign-in",
  manifest: "/resident/manifest.webmanifest",
  appleWebApp: { capable: true, title: "My hostel" },
};
export const dynamic = "force-dynamic";

/** Residents sign in with the username the hostel gave and their own password. */
export default async function ResidentSignInPage() {
  const home = await signedInHome();
  if (home) redirect(home);
  const words = await getLanguage();
  const t = translator(words.dictionary);

  return (
    <ResidentDoor {...words} title={t("Resident sign-in")}>
      <section aria-label={t("Sign in")} className="panel p-5">
        <ResidentSignInForm />
      </section>
      <section aria-labelledby="forgot-heading" className="space-y-1 text-sm text-slate-600">
        <h2 id="forgot-heading" className="font-semibold text-slate-900">
          {t("Forgot your password?")}
        </h2>
        <p>
          {t(
            "Ask the hostel office for a new set-up link. There is no reset by email or SMS. If you have your private link, open it and choose a new password there.",
          )}
        </p>
      </section>
      <p className="text-sm text-slate-600">
        {t("Do you run or work at a hostel?")}{" "}
        <Link href="/login" className="tap inline-block py-2 font-medium text-brand-700 underline">
          {t("Owner and staff sign-in")}
        </Link>
      </p>
    </ResidentDoor>
  );
}

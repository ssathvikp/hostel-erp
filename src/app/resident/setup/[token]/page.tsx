import type { Metadata } from "next";
import Link from "next/link";

import { buttonClass } from "@/components/ui";
import { ResidentDoor } from "@/features/resident-accounts/components/ResidentDoor";
import { SetupForm } from "@/features/resident-accounts/components/ResidentSignInForms";
import { getResidentSetup } from "@/features/resident-accounts/queries";
import { translator } from "@/features/resident-home/i18n";
import { getLanguage } from "@/features/resident-home/i18n/server";

export const metadata: Metadata = {
  title: "Choose your password",
  // The address works once: keep it out of search engines and referrers.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export const dynamic = "force-dynamic";

/** The one-time link from the hostel. Opening it does not use it up; saving does. */
export default async function ResidentSetupPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const [setup, words] = await Promise.all([getResidentSetup(token), getLanguage()]);
  const t = translator(words.dictionary);

  if (!setup) {
    return (
      <ResidentDoor {...words} title={t("This link no longer works")}>
        <section className="panel space-y-4 p-5">
          <p className="text-sm text-slate-700">
            {t(
              "A set-up link works once, for 7 days, and a newer one replaces it. Ask the hostel office for a new one.",
            )}
          </p>
          <Link href="/resident" className={buttonClass({ className: "w-full" })}>
            {t("Sign in")}
          </Link>
        </section>
      </ResidentDoor>
    );
  }
  return (
    <ResidentDoor {...words} title={t("Choose your password")}>
      <p className="text-sm text-slate-700">
        {t("Hello {name}. This is your sign-in for {hostel}.", {
          name: setup.resident_name,
          hostel: setup.hostel_name,
        })}
      </p>
      <section aria-label={t("Choose your password")} className="panel p-5">
        <SetupForm setup={token} username={setup.username} />
      </section>
      <p className="text-sm text-slate-600">
        {t("Nobody at the hostel can see your password. Do not tell it to anyone.")}
      </p>
    </ResidentDoor>
  );
}

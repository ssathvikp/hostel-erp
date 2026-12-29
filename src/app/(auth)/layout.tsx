import Link from "next/link";
import type { ReactNode } from "react";

import { KeyTag } from "@/components/shell/KeyTag";
import { LegalFooter } from "@/components/shell/LegalFooter";

/**
 * Sign-in, sign-up and password pages: a hostel wall, green to the shoulder
 * and white above, with the form pinned to it.
 */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col lg:grid lg:grid-cols-[5fr_6fr]">
      <header className="dado bg-brand-800 px-6 py-6 text-white lg:flex lg:flex-col lg:justify-between lg:border-r-[3px] lg:border-b-0 lg:border-amber-400 lg:p-12">
        <Link
          href="/login"
          className="flex w-fit items-center gap-3 rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
        >
          <KeyTag className="h-9 w-auto" />
          <span className="text-xl font-semibold">Hostel ERP</span>
        </Link>
        <div className="mt-6 max-lg:hidden">
          <p className="max-w-[14ch] text-5xl leading-[1.05] font-semibold [font-stretch:108%]">
            Every bed, every rupee, every day.
          </p>
          <p className="mt-5 max-w-md text-lg text-brand-100">
            Rooms, residents, rent and complaints for hostels and PGs, from your phone.
          </p>
        </div>
        <p className="text-sm text-brand-100 max-lg:hidden">Free for every hostel.</p>
      </header>
      <div className="flex flex-1 flex-col items-center px-4 py-8 lg:justify-center lg:py-12">
        <main className="panel w-full max-w-md p-6 sm:p-8">{children}</main>
        <LegalFooter className="pt-6" />
      </div>
    </div>
  );
}

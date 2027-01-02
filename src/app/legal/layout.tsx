import Link from "next/link";
import type { ReactNode } from "react";

import { KeyTag } from "@/components/shell/KeyTag";
import { LegalFooter } from "@/components/shell/LegalFooter";

/** The usual ring is black, so on the dark header it is white. */
const paintRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

/**
 * Public legal pages (E14-T11): payment gateways activate live payments only
 * for sites that publish them, and the privacy policy is the DPDP Act notice.
 */
export default function LegalLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-slate-50">
      <header className="border-b border-brand-900 bg-brand-800">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-2.5">
          <Link href="/" className={`flex min-h-11 items-center gap-2 rounded-md ${paintRing}`}>
            <KeyTag className="h-8 w-auto" />
            <span className="font-semibold text-white">Hostel ERP</span>
          </Link>
          <Link
            href="/login"
            className={`inline-flex min-h-11 items-center rounded-md px-2 text-sm font-medium text-white hover:underline ${paintRing}`}
          >
            Sign in
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-8">
        <article className="panel space-y-4 p-5 text-sm leading-6 text-slate-700 sm:p-8 [&_h1]:text-2xl [&_h1]:font-semibold [&_h1]:text-slate-900 [&_h2]:pt-2 [&_h2]:text-base [&_h2]:font-semibold [&_h2]:text-slate-900 [&_li]:ml-5 [&_li]:list-disc">
          {children}
        </article>
      </main>
      <LegalFooter />
    </div>
  );
}

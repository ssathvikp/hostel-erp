import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { PageHeader } from "@/components/shell/PageHeader";
import {
  Alert,
  buttonClass,
  CopyButton,
  EmptyState,
  focusRing,
  pageNumber,
  Pager,
} from "@/components/ui";
import { ClaimDialogs } from "@/features/upi/components/ClaimDialogs";
import {
  CLAIM_PAGE_SIZE,
  CLAIM_STATUSES,
  getClaims,
  type ClaimStatus,
} from "@/features/upi/queries";
import { cn } from "@/lib/cn";
import { requireActiveHostel } from "@/lib/hostels/active";
import { formatPaise } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "UPI payments" };

const day = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });
const at = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

const LABELS: Record<ClaimStatus, string> = {
  waiting: "Waiting",
  confirmed: "Received",
  rejected: "Not received",
};

const EMPTY: Record<ClaimStatus, { title: string; description: string }> = {
  waiting: {
    title: "No UPI payments to confirm",
    description: "When a resident says on their own page that they have paid, it waits here.",
  },
  confirmed: { title: "Nothing received yet", description: "Payments you confirm are kept here." },
  rejected: {
    title: "Nothing marked not received",
    description: "Payments that did not arrive are kept here with the reason.",
  },
};

/** What residents say they paid by UPI, until someone has looked at the bank. */
export default async function UpiPaymentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { hostel } = await requireActiveHostel();
  const params = await searchParams;
  const status = CLAIM_STATUSES.find((value) => value === params.show) ?? "waiting";
  const page = pageNumber(params.page);
  const href = (target: number, show: ClaimStatus = status) => {
    const next = new URLSearchParams();
    if (show !== "waiting") next.set("show", show);
    if (target > 1) next.set("page", String(target));
    return next.size ? `/fees/upi?${next}` : "/fees/upi";
  };

  const result = await getClaims(await createClient(), hostel.id, { status, page });
  if (!result) redirect(href(1));
  const { rows, total } = result;

  return (
    <div className="max-w-3xl space-y-4">
      <div>
        <Link
          href="/fees"
          className="inline-flex min-h-11 items-center text-sm font-medium text-brand-700 hover:underline md:min-h-0"
        >
          ← All fees
        </Link>
        <div className="mt-2">
          <PageHeader
            title="UPI payments to confirm"
            description="Nothing here counts as paid until you tap Received."
          />
        </div>
      </div>

      <Alert tone="warning" title="Check your bank or UPI app first">
        A screenshot can be faked. Find the reference in your own account before you tap Received.
      </Alert>

      <nav aria-label="Filter payments" className="flex flex-wrap gap-2">
        {CLAIM_STATUSES.map((value) => (
          <Link
            key={value}
            href={href(1, value)}
            aria-current={value === status ? "page" : undefined}
            className={buttonClass({
              variant: value === status ? "primary" : "secondary",
              size: "sm",
            })}
          >
            {LABELS[value]}
          </Link>
        ))}
      </nav>

      {rows.length === 0 ? (
        <EmptyState {...EMPTY[status]} />
      ) : (
        <ul className="space-y-3">
          {rows.map((row) => (
            <li
              key={row.id}
              className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 shadow-xs"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 space-y-1 text-sm text-slate-700">
                  <h2 className="font-semibold">
                    <Link
                      href={`/residents/${row.residentId}`}
                      className="text-brand-700 hover:underline"
                    >
                      {row.residentName}
                    </Link>
                    {row.roomNumber && ` · Room ${row.roomNumber}`}
                  </h2>
                  <p className="text-xl font-semibold text-slate-900 tabular-nums">
                    {formatPaise(row.amount)}
                  </p>
                  <p>Paid {day.format(new Date(row.paidOn))}</p>
                  <p className="text-xs text-slate-500">
                    Sent {at.format(new Date(row.createdAt))}
                  </p>
                </div>
                {row.proofUrl && (
                  <a
                    href={row.proofUrl}
                    target="_blank"
                    rel="noreferrer"
                    className={cn("shrink-0 rounded-md", focusRing)}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- a private, short-lived link */}
                    <img
                      src={row.proofUrl}
                      alt={`Screenshot from ${row.residentName}, opens larger`}
                      className="h-28 w-20 rounded-md border border-slate-200 object-cover"
                    />
                  </a>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <p>
                  <span className="text-slate-600">UPI reference </span>
                  <span className="font-mono font-medium text-slate-900">{row.reference}</span>
                </p>
                <CopyButton text={row.reference} label="Copy" />
              </div>
              {(row.proofReused || row.oldVpa) && (
                <ul className="space-y-1 text-sm font-medium text-red-700">
                  {row.proofReused && <li>This screenshot was sent before.</li>}
                  {row.oldVpa && <li>Paid to an old UPI ID, {row.oldVpa}.</li>}
                </ul>
              )}
              {row.status === "waiting" ? (
                <ClaimDialogs claim={row} />
              ) : (
                <div className="border-t border-slate-100 pt-3 text-sm text-slate-600">
                  <p>
                    {LABELS[row.status]}: {row.decidedBy ?? "Hostel"}
                    {row.decidedAt && `, ${at.format(new Date(row.decidedAt))}`}
                  </p>
                  {row.receiptNumber && (
                    <p>
                      Receipt <span className="font-mono">{row.receiptNumber}</span>
                    </p>
                  )}
                  {row.rejectReason && <p className="break-words">{row.rejectReason}</p>}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <Pager page={page} pageSize={CLAIM_PAGE_SIZE} total={total} href={(target) => href(target)} />
    </div>
  );
}

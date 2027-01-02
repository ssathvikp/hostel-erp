import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { PageHeader } from "@/components/shell/PageHeader";
import { Alert, EmptyState, FilterTabs, pageNumber, Pager } from "@/components/ui";
import { ClaimCard } from "@/features/upi/components/ClaimCard";
import {
  CLAIM_PAGE_SIZE,
  CLAIM_STATUSES,
  getClaims,
  type ClaimStatus,
} from "@/features/upi/queries";
import { requireActiveHostel } from "@/lib/hostels/active";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "UPI payments" };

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
      <PageHeader
        back={{ href: "/fees", label: "All fees" }}
        title="UPI payments"
        description="Nothing here counts as paid until you tap Received."
      />

      <Alert tone="warning" title="Check your bank or UPI app first">
        A screenshot can be faked. See that the money is in your own account before you tap
        Received.
      </Alert>

      <FilterTabs
        label="Filter payments"
        items={CLAIM_STATUSES.map((value) => ({
          href: href(1, value),
          label: LABELS[value],
          active: value === status,
        }))}
      />

      {rows.length === 0 ? (
        <EmptyState {...EMPTY[status]} />
      ) : (
        <ul className="space-y-3">
          {rows.map((row) => (
            <ClaimCard key={row.id} claim={row} />
          ))}
        </ul>
      )}
      <Pager page={page} pageSize={CLAIM_PAGE_SIZE} total={total} href={(target) => href(target)} />
    </div>
  );
}

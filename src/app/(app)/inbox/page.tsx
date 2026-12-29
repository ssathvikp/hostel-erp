import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { PageHeader } from "@/components/shell/PageHeader";
import { Badge, buttonClass, EmptyState, focusRing, pageNumber, Pager } from "@/components/ui";
import { getInbox, INBOX_PAGE_SIZE } from "@/features/conversations/queries";
import { timeAgo } from "@/features/dashboard/components/Panels";
import { PhoneNotifications } from "@/features/push/components/PhoneNotifications";
import { pushPublicKey } from "@/features/push/config";
import { cn } from "@/lib/cn";
import { requireActiveHostel } from "@/lib/hostels/active";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Inbox" };

/** What residents write from their own page, longest waiting first. */
export default async function InboxPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { hostel } = await requireActiveHostel();
  const params = await searchParams;
  const all = params.show === "all";
  const page = pageNumber(params.page);
  const href = (target: number, showAll = all) => {
    const next = new URLSearchParams();
    if (showAll) next.set("show", "all");
    if (target > 1) next.set("page", String(target));
    return next.size ? `/inbox?${next}` : "/inbox";
  };

  const result = await getInbox(await createClient(), hostel.id, { waitingOnly: !all, page });
  if (!result) redirect(href(1));
  const { rows, total } = result;
  const publicKey = pushPublicKey();

  return (
    <div className="max-w-3xl space-y-4">
      <PageHeader
        title="Inbox"
        description={`Messages from residents of ${hostel.name}. Your reply appears on their page.`}
      />
      <nav aria-label="Filter messages" className="flex gap-2">
        {[
          { label: "Waiting for a reply", on: !all, to: href(1, false) },
          { label: "All", on: all, to: href(1, true) },
        ].map((tab) => (
          <Link
            key={tab.label}
            href={tab.to}
            aria-current={tab.on ? "page" : undefined}
            className={buttonClass({ variant: tab.on ? "primary" : "secondary", size: "sm" })}
          >
            {tab.label}
          </Link>
        ))}
      </nav>

      {rows.length === 0 ? (
        <EmptyState
          title={all ? "No messages yet" : "Nobody is waiting for a reply"}
          description="Residents write from their own page. Share it from a resident's record."
        />
      ) : (
        <ul className="panel divide-y divide-slate-100 overflow-hidden">
          {rows.map((row) => (
            <li key={row.id}>
              <Link
                href={`/inbox/${row.residentId}?with=${row.audience}`}
                className={cn(
                  "block px-4 py-3 hover:bg-brand-50 focus-visible:-outline-offset-2",
                  focusRing,
                )}
              >
                <span className="flex items-center justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-2">
                    {row.unread && (
                      <span
                        role="img"
                        aria-label="Unread"
                        className="size-2.5 shrink-0 rounded-full bg-amber-400"
                      />
                    )}
                    <span className="truncate font-semibold text-slate-900">
                      {row.residentName}
                    </span>
                    {row.audience === "owner" && <Badge tone="warning">Only you</Badge>}
                  </span>
                  <span className="shrink-0 text-xs text-slate-500">
                    {timeAgo(row.lastMessageAt)}
                  </span>
                </span>
                {row.last && (
                  <span
                    className={cn(
                      "mt-0.5 block truncate text-sm",
                      row.unread ? "font-medium text-slate-900" : "text-slate-600",
                    )}
                  >
                    {row.last.fromHostel && "Hostel: "}
                    {row.last.body}
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {publicKey && (
        <PhoneNotifications
          publicKey={publicKey}
          description="New messages, complaints and payments to confirm, on this phone, for free. Resident names and amounts are never shown."
        />
      )}
      <Pager page={page} pageSize={INBOX_PAGE_SIZE} total={total} href={href} />
    </div>
  );
}

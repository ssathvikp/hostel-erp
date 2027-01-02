import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { PageHeader } from "@/components/shell/PageHeader";
import { buttonClass, EmptyState, FilterTabs, pageNumber, Pager } from "@/components/ui";
import { ComplaintCards } from "@/features/complaints/components/ComplaintCards";
import {
  COMPLAINT_PAGE_SIZE,
  getComplaintCounts,
  getComplaints,
} from "@/features/complaints/queries";
import { requireActiveHostel } from "@/lib/hostels/active";
import { createClient } from "@/lib/supabase/server";
import { uuid } from "@/lib/validation";

export const metadata: Metadata = { title: "Complaints" };

type SearchParams = Record<string, string | string[] | undefined>;

function single(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function id(value: string | undefined): string | null {
  return value && uuid("Id").safeParse(value).success ? value : null;
}

/**
 * What is in progress, and a second tab for what is finished (E15-T2). Links
 * from other pages can narrow the list to a room, to what is late, or to
 * what has no worker.
 */
export default async function ComplaintsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const { user, hostel } = await requireActiveHostel();
  const params = await searchParams;
  const roomId = id(single(params.room));
  const overdue = single(params.overdue) === "1";
  const needsWorker = single(params.worker) === "none";
  const show = single(params.show);
  const view = roomId
    ? "all"
    : show === "finished" && !overdue && !needsWorker
      ? "finished"
      : "progress";
  const page = pageNumber(params.page);
  const href = (target: number) => {
    const next = new URLSearchParams();
    for (const key of ["show", "room", "overdue", "worker"]) {
      const text = single(params[key]);
      if (text) next.set(key, text);
    }
    if (target > 1) next.set("page", String(target));
    return next.size ? `/complaints?${next}` : "/complaints";
  };

  const supabase = await createClient();
  const [counts, list] = await Promise.all([
    getComplaintCounts(supabase, hostel.id),
    getComplaints(supabase, hostel.id, { status: view, roomId, needsWorker, overdue, page }),
  ]);
  if (!list) redirect(href(1));
  const narrowed = roomId
    ? "Every complaint for this room"
    : overdue
      ? "Only late complaints"
      : needsWorker
        ? "Only complaints with nobody on them"
        : null;

  return (
    <>
      <PageHeader
        title="Complaints"
        actions={
          <>
            {user.role === "owner" && (
              <Link
                href="/complaints/maintenance"
                className={buttonClass({ variant: "secondary" })}
              >
                Preventive maintenance
              </Link>
            )}
            <Link href="/complaints/new" className={buttonClass()}>
              Raise complaint
            </Link>
          </>
        }
      />

      <div className="space-y-4">
        <FilterTabs
          label="Complaints to show"
          items={[
            {
              href: "/complaints",
              label: `In progress (${counts.open})`,
              active: view === "progress" && !narrowed,
            },
            {
              href: "/complaints?show=finished",
              label: `Finished (${counts.finished})`,
              active: view === "finished",
            },
          ]}
        />
        {narrowed && (
          <p className="text-sm text-slate-600">
            {narrowed}.{" "}
            <Link
              href="/complaints"
              className="inline-flex min-h-11 items-center font-medium text-brand-700 underline md:min-h-0"
            >
              Show all
            </Link>
          </p>
        )}
        {list.rows.length === 0 ? (
          <EmptyState
            title={
              view === "finished"
                ? "Nothing finished yet"
                : narrowed
                  ? "No complaints here"
                  : "No complaints in progress"
            }
          />
        ) : (
          <>
            <ComplaintCards rows={list.rows} />
            <Pager page={page} pageSize={COMPLAINT_PAGE_SIZE} total={list.total} href={href} />
          </>
        )}
      </div>
    </>
  );
}

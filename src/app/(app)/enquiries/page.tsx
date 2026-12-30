import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { PageHeader } from "@/components/shell/PageHeader";
import {
  buttonClass,
  EmptyState,
  focusRing,
  pageNumber,
  Pager,
  PhoneCollapse,
  PhoneLink,
} from "@/components/ui";
import {
  AddEnquiryForm,
  CloseEnquiryButton,
  FollowUpForm,
} from "@/features/enquiries/components/EnquiryForms";
import {
  ENQUIRY_PAGE_SIZE,
  getEnquiries,
  getFreeBeds,
  getVisitorStart,
  type Enquiry,
} from "@/features/enquiries/queries";
import { getLeaving } from "@/features/leaving/queries";
import { SHARING_TYPE_LABELS } from "@/features/rooms/options";
import { cn } from "@/lib/cn";
import { requireActiveHostel } from "@/lib/hostels/active";
import { createClient } from "@/lib/supabase/server";
import { todayIst, uuid } from "@/lib/validation";
import { whatsappLink } from "@/lib/whatsapp";
import { SHARING_TYPES } from "@/types";

export const metadata: Metadata = { title: "Enquiries" };

const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const formatDay = (value: string) => day.format(new Date(value));
const askedOn = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  timeZone: "Asia/Kolkata",
});

const beds = (n: number) => `${n} ${n === 1 ? "bed" : "beds"}`;

function callDay(followUpOn: string, today: string) {
  if (followUpOn < today) return `Call was due on ${formatDay(followUpOn)}`;
  return followUpOn === today ? "Call today" : `Call on ${formatDay(followUpOn)}`;
}

function wants({ sharing, moveInOn }: Enquiry) {
  const room = sharing ? `${SHARING_TYPE_LABELS[sharing]} sharing` : "Any room";
  return moveInOn ? `${room}, from ${formatDay(moveInOn)}` : room;
}

function EnquiryItem({ row, hostel, today }: { row: Enquiry; hostel: string; today: string }) {
  const due = row.followUpOn <= today;
  return (
    <li className="space-y-3 px-4 py-4">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1">
        <div className="min-w-0">
          <h3 className="font-semibold break-words text-slate-900">{row.name}</h3>
          <p className="text-sm text-slate-700">{wants(row)}</p>
        </div>
        {!row.outcome && (
          <p className={cn("text-sm", due ? "font-medium text-red-700" : "text-slate-600")}>
            {callDay(row.followUpOn, today)}
          </p>
        )}
      </div>
      {row.note && (
        <p className="text-sm break-words whitespace-pre-line text-slate-600">{row.note}</p>
      )}
      <p className="text-xs text-slate-500">
        Asked on {askedOn.format(new Date(row.createdAt))}
        {row.recordedBy && `, added by ${row.recordedBy}`}
      </p>
      {row.outcome ? (
        <div className="flex flex-wrap items-center gap-3 text-sm text-slate-700">
          <span>{row.outcome === "joined" ? "Moved in" : "Not coming"}</span>
          <PhoneLink phone={row.phone} />
          {row.outcome === "lost" && (
            <CloseEnquiryButton id={row.id} name={row.name} outcome="open" />
          )}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <a
              href={`tel:+91${row.phone}`}
              aria-label={`Call ${row.name} on ${row.phone}`}
              className={buttonClass({ variant: due ? "primary" : "secondary" })}
            >
              Call {row.phone}
            </a>
            <a
              href={whatsappLink(
                `Hello ${row.name}, this is ${hostel}. You asked us about a bed. Are you still looking?`,
                row.phone,
              )}
              target="_blank"
              rel="noreferrer"
              aria-label={`WhatsApp ${row.name}`}
              className={buttonClass({ variant: "secondary" })}
            >
              WhatsApp
            </a>
          </div>
          <details>
            <summary
              className={cn(
                "inline-flex min-h-11 cursor-pointer items-center rounded text-sm font-medium text-brand-700 hover:underline",
                focusRing,
              )}
            >
              After the call<span className="sr-only"> with {row.name}</span>
            </summary>
            <div className="mt-2 space-y-4">
              <FollowUpForm id={row.id} name={row.name} followUpOn={row.followUpOn} />
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/residents/new?enquiry=${row.id}`}
                  className={buttonClass({ size: "sm" })}
                >
                  Register as resident
                </Link>
                <CloseEnquiryButton id={row.id} name={row.name} outcome="joined" />
                <CloseEnquiryButton id={row.id} name={row.name} outcome="lost" />
              </div>
            </div>
          </details>
        </>
      )}
    </li>
  );
}

/** People asking about a bed, and whom to call back today. */
export default async function EnquiriesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { hostel } = await requireActiveHostel();
  const params = await searchParams;
  const closed = params.show === "closed";
  const page = pageNumber(params.page);
  const visitorId = uuid("Visitor").safeParse(params.visitor);
  const supabase = await createClient();
  const [enquiries, free, leaving, visitor] = await Promise.all([
    getEnquiries(supabase, hostel.id, { closed, page }),
    getFreeBeds(supabase, hostel.id),
    getLeaving(supabase, hostel.id),
    visitorId.success ? getVisitorStart(supabase, hostel.id, visitorId.data) : null,
  ]);
  if (!enquiries) redirect(closed ? "/enquiries?show=closed" : "/enquiries");

  const today = todayIst();
  const freeTypes = SHARING_TYPES.filter((type) => free[type]);
  const freeTotal = freeTypes.reduce((sum, type) => sum + (free[type] ?? 0), 0);
  const opening = leaving.filter((notice) => notice.confirmed);
  const lastOpening = opening.at(-1);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Enquiries"
        description="People asking about a bed, and when to call them."
      />

      <p className="text-sm text-slate-700">
        <span className="font-semibold text-slate-900">
          {freeTotal === 0 ? "No beds are free now." : `${beds(freeTotal)} free now`}
        </span>
        {freeTotal > 0 &&
          `: ${freeTypes.map((type) => `${free[type]} in ${SHARING_TYPE_LABELS[type].toLowerCase()}`).join(", ")} sharing.`}
        {lastOpening &&
          ` ${beds(opening.length)} more ${opening.length === 1 ? "opens" : "open"} by ${formatDay(lastOpening.leaveOn)}.`}{" "}
        <Link href="/occupancy" className="font-medium text-brand-700 underline">
          See the beds
        </Link>
      </p>

      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start lg:gap-8">
        <div className="lg:col-start-2 lg:row-start-1">
          <PhoneCollapse title="Add someone" defaultOpen={visitor !== null}>
            <section aria-labelledby="add-heading" className="panel p-5 sm:p-6">
              <h2 id="add-heading" className="mb-4 text-base font-semibold text-slate-900">
                Someone asking about a bed
              </h2>
              <AddEnquiryForm start={visitor ?? undefined} />
            </section>
          </PhoneCollapse>
        </div>
        <div className="mt-6 min-w-0 space-y-4 lg:col-start-1 lg:row-start-1 lg:mt-0">
          <nav aria-label="Filter enquiries" className="flex gap-4 text-sm font-medium">
            {[
              { href: "/enquiries", label: "To call", active: !closed },
              { href: "/enquiries?show=closed", label: "Closed", active: closed },
            ].map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={item.active ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center rounded md:min-h-0",
                  focusRing,
                  item.active ? "text-slate-900 underline" : "text-brand-700 hover:underline",
                )}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          {closed && (
            <p className="text-sm text-slate-600">
              Closed enquiries are deleted after 90 days, with the name and number.
            </p>
          )}
          {enquiries.rows.length === 0 ? (
            <EmptyState
              title={closed ? "No closed enquiries" : "Nobody to call"}
              description={
                closed ? undefined : "Add people who ask about a bed, so that nobody is forgotten."
              }
            />
          ) : (
            <section aria-labelledby="list-heading">
              <h2 id="list-heading" className="sr-only">
                {closed ? "Closed enquiries" : "People to call"}
              </h2>
              <ul className="panel divide-y divide-slate-100">
                {enquiries.rows.map((row) => (
                  <EnquiryItem key={row.id} row={row} hostel={hostel.name} today={today} />
                ))}
              </ul>
            </section>
          )}
          <Pager
            page={page}
            pageSize={ENQUIRY_PAGE_SIZE}
            total={enquiries.total}
            href={(to) => `/enquiries?${closed ? "show=closed&" : ""}page=${to}`}
          />
        </div>
      </div>
    </div>
  );
}

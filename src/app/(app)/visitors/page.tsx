import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { PageHeader } from "@/components/shell/PageHeader";
import {
  EmptyState,
  focusRing,
  pageNumber,
  Pager,
  Table,
  TBody,
  Td,
  Th,
  THead,
  Tr,
} from "@/components/ui";
import { getNightSheet } from "@/features/mess/queries";
import {
  SignInVisitorForm,
  SignOutVisitorButton,
} from "@/features/visitors/components/VisitorForms";
import { VISITOR_PURPOSE_LABELS } from "@/features/visitors/options";
import { getVisitors, VISITOR_PAGE_SIZE } from "@/features/visitors/queries";
import { cn } from "@/lib/cn";
import { requireActiveHostel } from "@/lib/hostels/active";
import { createClient } from "@/lib/supabase/server";
import { todayIst } from "@/lib/validation";

export const metadata: Metadata = { title: "Visitors" };

const at = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

/** The gate register: who came, whom they saw and when they left (EP-12). */
export default async function VisitorsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { hostel } = await requireActiveHostel();
  const params = await searchParams;
  const inside = params.show !== "all";
  const page = pageNumber(params.page);
  const supabase = await createClient();
  const [visitors, people] = await Promise.all([
    getVisitors(supabase, hostel.id, { inside, page }),
    getNightSheet(supabase, hostel.id, todayIst()),
  ]);
  if (!visitors) redirect(inside ? "/visitors" : "/visitors?show=all");

  return (
    <div className="space-y-6">
      <PageHeader title="Visitors" description="Who came to the hostel, and who is still inside." />
      <section aria-labelledby="sign-in-heading" className="panel p-5 sm:p-6">
        <h2 id="sign-in-heading" className="mb-4 text-base font-semibold text-slate-900">
          Someone at the gate
        </h2>
        <SignInVisitorForm
          residents={people.map((person) => ({
            id: person.residentId,
            label: `${person.name} (room ${person.room})`,
          }))}
        />
      </section>

      <nav aria-label="Filter visitors" className="flex gap-4 text-sm font-medium">
        {[
          { href: "/visitors", label: "Inside now", active: inside },
          { href: "/visitors?show=all", label: "Everyone", active: !inside },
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

      {visitors.rows.length === 0 ? (
        <EmptyState title={inside ? "No visitors inside" : "No visitors recorded yet"} />
      ) : (
        <Table caption={inside ? "Visitors inside now" : "All visitors"}>
          <THead>
            <tr>
              <Th>Visitor</Th>
              <Th>Why</Th>
              <Th>Visiting</Th>
              <Th>Came</Th>
              <Th>Left</Th>
              <Th>Signed in by</Th>
            </tr>
          </THead>
          <TBody>
            {visitors.rows.map((row) => (
              <Tr key={row.id}>
                <Td phone="title" className="whitespace-normal">
                  <span className="font-medium">{row.name}</span>
                  <span className="block text-xs text-slate-500">
                    {[row.phone, row.vehicle].filter(Boolean).join(" · ")}
                  </span>
                </Td>
                <Td label="Why" className="whitespace-normal">
                  {VISITOR_PURPOSE_LABELS[row.purpose]}
                  {row.note && <span className="block text-xs text-slate-500">{row.note}</span>}
                  {row.purpose === "enquiry" && (
                    <Link
                      href={`/enquiries?visitor=${row.id}`}
                      aria-label={`Add ${row.name} to enquiries`}
                      className="flex min-h-11 items-center text-brand-700 hover:underline md:min-h-0"
                    >
                      Add to enquiries
                    </Link>
                  )}
                </Td>
                <Td label="Visiting">
                  {row.visiting ? (
                    <Link
                      href={`/residents/${row.visiting.id}`}
                      className="text-brand-700 hover:underline"
                    >
                      {row.visiting.name}
                    </Link>
                  ) : (
                    "—"
                  )}
                </Td>
                <Td label="Came">{at.format(new Date(row.cameAt))}</Td>
                <Td label="Left">
                  {row.leftAt ? (
                    at.format(new Date(row.leftAt))
                  ) : (
                    <SignOutVisitorButton id={row.id} name={row.name} />
                  )}
                </Td>
                <Td label="Signed in by" phone="hide">
                  {row.recordedBy ?? "—"}
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
      <Pager
        page={page}
        pageSize={VISITOR_PAGE_SIZE}
        total={visitors.total}
        href={(to) => `/visitors?${inside ? "" : "show=all&"}page=${to}`}
      />
    </div>
  );
}

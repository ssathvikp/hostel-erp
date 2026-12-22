import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { PageHeader } from "@/components/shell/PageHeader";
import { buttonClass, EmptyState } from "@/components/ui";
import { AnswerForm } from "@/features/resident-home/components/HomeForms";
import { getQuestions, QUESTION_PAGE_SIZE } from "@/features/resident-home/queries";
import { requireActiveHostel } from "@/lib/hostels/active";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Questions" };

const at = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

/** What residents have asked from their own page, waiting ones first. */
export default async function QuestionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { hostel } = await requireActiveHostel();
  const params = await searchParams;
  const answered = params.show === "answered";
  const requested = Number(params.page);
  const page = Number.isInteger(requested) && requested > 1 ? requested : 1;
  const href = (target: number, showAnswered = answered) => {
    const next = new URLSearchParams();
    if (showAnswered) next.set("show", "answered");
    if (target > 1) next.set("page", String(target));
    return next.size ? `/questions?${next}` : "/questions";
  };

  const result = await getQuestions(await createClient(), hostel.id, { answered, page });
  if (!result) redirect(href(1));
  const { rows, total } = result;
  const lastPage = Math.max(1, Math.ceil(total / QUESTION_PAGE_SIZE));

  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Questions"
        description={`Asked by residents of ${hostel.name} from their own page. Your answer appears there.`}
      />
      <nav aria-label="Filter questions" className="mb-4 flex gap-2">
        {[
          { label: "Waiting", on: !answered, to: href(1, false) },
          { label: "Answered", on: answered, to: href(1, true) },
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
          title={answered ? "Nothing answered yet" : "No questions waiting"}
          description={
            answered
              ? "Questions you answer are kept here."
              : "Residents ask from their own page. Share it from a resident's record."
          }
        />
      ) : (
        <ul className="space-y-3">
          {rows.map((row) => (
            <li
              key={row.id}
              className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 shadow-xs"
            >
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  <Link
                    href={`/residents/${row.residentId}`}
                    className="text-brand-700 hover:underline"
                  >
                    {row.residentName}
                  </Link>
                  {row.roomNumber && ` · Room ${row.roomNumber}`}
                </h2>
                <p className="text-xs text-slate-500">{at.format(new Date(row.createdAt))}</p>
              </div>
              <p className="text-sm break-words whitespace-pre-line text-slate-800">
                {row.question}
              </p>
              {row.answer && (
                <div className="border-l-2 border-emerald-300 pl-3">
                  <p className="text-sm break-words whitespace-pre-line text-slate-700">
                    {row.answer}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {row.answeredBy}
                    {row.answeredAt && `, ${at.format(new Date(row.answeredAt))}`}
                  </p>
                </div>
              )}
              <AnswerForm key={row.answeredAt ?? "waiting"} id={row.id} answer={row.answer} />
            </li>
          ))}
        </ul>
      )}
      {lastPage > 1 && (
        <nav
          aria-label="Pagination"
          className="mt-4 flex items-center justify-end gap-2 text-sm text-slate-600"
        >
          {page > 1 && (
            <Link
              href={href(page - 1)}
              className={buttonClass({ variant: "secondary", size: "sm" })}
            >
              Previous
            </Link>
          )}
          <span>
            Page {page} of {lastPage}
          </span>
          {page < lastPage && (
            <Link
              href={href(page + 1)}
              className={buttonClass({ variant: "secondary", size: "sm" })}
            >
              Next
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}

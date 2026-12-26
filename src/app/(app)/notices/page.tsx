import type { Metadata } from "next";

import { PageHeader } from "@/components/shell/PageHeader";
import { Badge, EmptyState } from "@/components/ui";
import { NoticeBody } from "@/features/notices/components/NoticeBody";
import { NoticeControls, NoticeForm } from "@/features/notices/components/NoticeForms";
import { NOTICE_KIND_LABELS, NOTICE_KIND_TONES } from "@/features/notices/options";
import { getNotices } from "@/features/notices/queries";
import { getMessage } from "@/features/resident-messages/queries";
import { canGoToEveryone, renderMessage } from "@/features/resident-messages/render";
import { requireActiveHostel } from "@/lib/hostels/active";
import { createClient } from "@/lib/supabase/server";
import { todayIst, uuid } from "@/lib/validation";

export const metadata: Metadata = { title: "Notice board" };

const at = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });
const day = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });

/** What residents see on their page. Owners post; staff can read it. */
export default async function NoticesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { user, hostel } = await requireActiveHostel();
  const supabase = await createClient();
  const isOwner = user.role === "owner";
  // From the messages page: only its id is in the address, never the text.
  const messageId = uuid("Message").safeParse((await searchParams).message);
  const [notices, message] = await Promise.all([
    getNotices(supabase, hostel.id),
    isOwner && messageId.success ? getMessage(supabase, hostel.id, messageId.data) : null,
  ]);
  const draft =
    message && canGoToEveryone(message)
      ? { title: message.title, body: renderMessage(message.body, hostel.name) }
      : null;

  return (
    <div className="max-w-3xl space-y-8">
      <PageHeader
        title="Notice board"
        description={`The food menu and messages for everyone staying at ${hostel.name}. They appear on each resident's page.`}
      />

      {isOwner && (
        <section
          aria-labelledby="post-heading"
          className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
        >
          <h2 id="post-heading" className="mb-4 text-base font-semibold text-slate-900">
            Post something
          </h2>
          <NoticeForm today={todayIst()} draft={draft} />
        </section>
      )}

      <section aria-labelledby="board-heading" className="space-y-3">
        <h2 id="board-heading" className="text-base font-semibold text-slate-900">
          On the board
        </h2>
        {notices.length === 0 ? (
          <EmptyState
            title="Nothing on the board"
            description={
              isOwner
                ? "Post this week's food menu to get started."
                : "The owner has not posted anything yet."
            }
          />
        ) : (
          <ul className="space-y-3">
            {notices.map((notice) => (
              <li
                key={notice.id}
                className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 shadow-xs"
              >
                <div>
                  <div className="mb-1 flex flex-wrap gap-2">
                    <Badge tone={NOTICE_KIND_TONES[notice.kind]}>
                      {NOTICE_KIND_LABELS[notice.kind]}
                    </Badge>
                    {notice.pinned && <Badge>At the top</Badge>}
                    {notice.expired && <Badge tone="warning">No longer shown</Badge>}
                  </div>
                  <h3 className="font-semibold break-words text-slate-900">{notice.title}</h3>
                  <p className="text-xs text-slate-500">
                    Posted {at.format(new Date(notice.createdAt))}
                    {notice.showUntil &&
                      ` · ${notice.expired ? "Shown" : "Showing"} until ${day.format(new Date(notice.showUntil))}`}
                  </p>
                </div>
                <NoticeBody {...notice} />
                {isOwner && (
                  <NoticeControls id={notice.id} title={notice.title} pinned={notice.pinned} />
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

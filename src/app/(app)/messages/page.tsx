import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/shell/PageHeader";
import { EmptyState, focusRing } from "@/components/ui";
import { MessageComposer } from "@/features/resident-messages/components/MessageComposer";
import { getMessagePeople, getRecentMessages } from "@/features/resident-messages/queries";
import { FEE_MESSAGES } from "@/features/resident-messages/templates";
import { cn } from "@/lib/cn";
import { requireActiveHostel } from "@/lib/hostels/active";
import { smsProvider } from "@/lib/sms/provider";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Message residents" };

const at = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });

const KINDS = ["fee_reminder", "fee_pending"] as const;

/** Two buttons for fees, and one message to many: written once, sent by the app. */
export default async function MessagesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { user, hostel } = await requireActiveHostel();
  const { send } = await searchParams;
  const kind = KINDS.find((name) => name === send) ?? "general";
  const supabase = await createClient();
  const people = await getMessagePeople(supabase, hostel.id);
  const recent = kind === "general" ? await getRecentMessages(supabase, hostel.id) : [];
  const provider = smsProvider();
  const sms = provider?.kinds ?? [];
  const composer = (
    <div className="panel p-4 sm:p-6">
      <MessageComposer
        key={kind}
        kind={kind}
        hostelName={hostel.name}
        people={people}
        canSms={user.role === "owner" && sms.includes("fee_due") && sms.includes("fee_overdue")}
        smsTest={provider?.name === "log"}
      />
    </div>
  );

  if (kind !== "general") {
    const { title, about } = FEE_MESSAGES[kind];
    return (
      <div className="max-w-3xl space-y-4">
        <PageHeader
          back={{ href: "/messages", label: "All messages" }}
          title={title}
          description={about}
        />
        {people.some((person) => person.feeGroup === kind || person.feeGroup === "waiting") ? (
          composer
        ) : (
          <EmptyState
            title="Nobody to send this to"
            description={
              kind === "fee_reminder"
                ? "No bill is open and not yet late."
                : "Nothing is late, and no bill is part paid."
            }
          />
        )}
      </div>
    );
  }

  return (
    <div className="max-w-3xl space-y-8">
      <PageHeader
        title="Message residents"
        description="Write once. It goes to each person's own page, for free."
      />
      {people.length === 0 ? (
        <EmptyState
          title="Nobody to message yet"
          description="Give a resident a bed first, then you can write to them here."
        />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            {KINDS.map((name) => {
              const count = people.filter((person) => person.feeGroup === name).length;
              return (
                <Link
                  key={name}
                  href={`/messages?send=${name}`}
                  className={cn("panel block p-4 hover:bg-brand-50", focusRing)}
                >
                  <span className="block font-semibold text-slate-900 underline">
                    {FEE_MESSAGES[name].button}
                  </span>
                  <span className="mt-1 block text-sm text-slate-600">
                    {FEE_MESSAGES[name].about}
                  </span>
                  <span className="mt-2 block text-sm font-medium text-slate-900">
                    {count === 0 ? "Nobody now" : `${count} ${count === 1 ? "person" : "people"}`}
                  </span>
                </Link>
              );
            })}
          </div>
          <section aria-labelledby="mass-heading" className="space-y-3">
            <h2 id="mass-heading" className="text-lg font-semibold text-slate-900">
              Write to many people
            </h2>
            {composer}
          </section>
        </>
      )}

      {recent.length > 0 && (
        <section aria-labelledby="recent-heading" className="space-y-3">
          <h2 id="recent-heading" className="text-lg font-semibold text-slate-900">
            Earlier messages
          </h2>
          <ul className="divide-y divide-slate-100 panel">
            {recent.map((message) => (
              <li key={message.id}>
                <Link
                  href={`/messages/${message.id}`}
                  className="flex min-h-14 items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-slate-50"
                >
                  <span className="min-w-0">
                    <span className="block font-medium break-words text-brand-700">
                      {message.title}
                    </span>
                    <span className="text-xs text-slate-600">
                      {at.format(new Date(message.created_at))}
                      {message.created_by_name && `, ${message.created_by_name}`}
                    </span>
                  </span>
                  <span className="shrink-0 text-slate-600">
                    {message.on_page > 0
                      ? `${message.people} ${message.people === 1 ? "person" : "people"}`
                      : `${message.opened} of ${message.people} opened`}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="text-xs text-slate-500">Messages are deleted after 90 days.</p>
        </section>
      )}
    </div>
  );
}

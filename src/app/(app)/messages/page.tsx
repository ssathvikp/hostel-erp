import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/shell/PageHeader";
import { EmptyState } from "@/components/ui";
import { MessageComposer } from "@/features/resident-messages/components/MessageComposer";
import { getMessagePeople, getRecentMessages } from "@/features/resident-messages/queries";
import { requireActiveHostel } from "@/lib/hostels/active";
import { siteUrl } from "@/lib/payments/config";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Message residents" };

const at = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });

/** Write once, then send by hand for free from the hostel's own WhatsApp. */
export default async function MessagesPage() {
  const { hostel } = await requireActiveHostel();
  const supabase = await createClient();
  const [people, recent] = await Promise.all([
    getMessagePeople(supabase, hostel.id),
    getRecentMessages(supabase, hostel.id),
  ]);

  return (
    <div className="max-w-3xl space-y-8">
      <PageHeader
        title="Message residents"
        description="Write once, then send it from your own WhatsApp. It is free: you tap to send each one."
      />
      {people.length === 0 ? (
        <EmptyState
          title="Nobody to message yet"
          description="Give a resident a bed first, then you can write to them here."
        />
      ) : (
        <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
          <MessageComposer hostelName={hostel.name} people={people} siteUrl={siteUrl()} />
        </div>
      )}

      {recent.length > 0 && (
        <section aria-labelledby="recent-heading" className="space-y-3">
          <h2 id="recent-heading" className="text-base font-semibold text-slate-900">
            Earlier messages
          </h2>
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white shadow-xs">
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
                    {message.opened} of {message.people} opened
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

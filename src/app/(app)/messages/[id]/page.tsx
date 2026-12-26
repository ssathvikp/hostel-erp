import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/shell/PageHeader";
import { Alert, buttonClass, CopyButton } from "@/components/ui";
import { SendList, type SendPerson } from "@/features/resident-messages/components/SendList";
import { getMessage, getMessageSheet } from "@/features/resident-messages/queries";
import { canGoToEveryone, renderMessage } from "@/features/resident-messages/render";
import { requireActiveHostel } from "@/lib/hostels/active";
import { createClient } from "@/lib/supabase/server";
import { uuid } from "@/lib/validation";
import { whatsappLink } from "@/lib/whatsapp";

export const metadata: Metadata = { title: "Send a message" };

/** How to send one message, and how far that has got. */
export default async function MessagePage({ params }: { params: Promise<{ id: string }> }) {
  const { user, hostel } = await requireActiveHostel();
  const { id } = await params;
  if (!uuid("Message").safeParse(id).success) notFound();
  const supabase = await createClient();
  const message = await getMessage(supabase, hostel.id, id);
  if (!message) notFound();
  const sheet = await getMessageSheet(supabase, message.id);

  const forEveryone = canGoToEveryone(message);
  // {hostel} is filled in; anything personal stays as written.
  const shared = renderMessage(message.body, hostel.name);
  const aboutMoney =
    message.audience === "owing" ||
    message.audience === "overdue" ||
    message.body.includes("{amount}");
  const people: SendPerson[] = sheet.map((person) => ({
    id: person.id,
    name: person.fullName,
    room: person.roomNumber,
    phone: person.phone,
    text: renderMessage(message.body, hostel.name, person),
    state: person.openedAt ? "opened" : person.skipped ? "skipped" : "waiting",
    openedBy: person.openedBy,
    passOver: !person.here ? "Left" : aboutMoney && person.owed === 0 ? "Paid since" : null,
  }));
  const phones = sheet.flatMap((person) => (person.here && person.phone ? [person.phone] : []));

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <Link
          href="/messages"
          className="inline-flex min-h-11 items-center text-sm font-medium text-brand-700 hover:underline md:min-h-0"
        >
          ← All messages
        </Link>
        <div className="mt-2">
          <PageHeader title={message.title} />
        </div>
      </div>

      <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm break-words whitespace-pre-line text-slate-900">
        {shared}
      </p>

      <section aria-labelledby="everyone-heading" className="space-y-3">
        <h2 id="everyone-heading" className="text-base font-semibold text-slate-900">
          Send to everyone at once
        </h2>
        {forEveryone ? (
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <a
              href={whatsappLink(shared)}
              target="_blank"
              rel="noreferrer"
              className={buttonClass()}
            >
              Share to WhatsApp group
            </a>
            {user.role === "owner" && (
              <Link
                href={`/notices?message=${message.id}`}
                className={buttonClass({ variant: "secondary" })}
              >
                Post on the notice board
              </Link>
            )}
          </div>
        ) : (
          <p className="text-sm text-slate-700">
            This message is personal, so it cannot go to a group. Send it one by one below.
          </p>
        )}
        <details className="text-sm">
          <summary className="flex min-h-11 cursor-pointer items-center font-medium text-brand-700">
            Use a WhatsApp broadcast list
          </summary>
          <div className="space-y-3 pb-2">
            <p className="text-slate-700">
              Only people who saved your number get a broadcast.
              {!forEveryone && " The words in { } are not filled in there."}
            </p>
            <div className="flex flex-wrap gap-2">
              <CopyButton text={shared} label="Copy text" />
              {phones.length > 0 && (
                <CopyButton
                  text={phones.map((phone) => `+91${phone}`).join("\n")}
                  label="Copy phone numbers"
                />
              )}
            </div>
          </div>
        </details>
      </section>

      <section aria-labelledby="one-heading" className="space-y-3">
        <h2 id="one-heading" className="text-base font-semibold text-slate-900">
          Send one by one
        </h2>
        <Alert tone="info">
          Send only to your own residents, and stop if someone asks you to. WhatsApp can restrict
          numbers that people report.
        </Alert>
        <SendList messageId={message.id} title={message.title} people={people} />
      </section>
    </div>
  );
}

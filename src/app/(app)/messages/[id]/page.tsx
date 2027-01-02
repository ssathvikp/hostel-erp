import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/shell/PageHeader";
import { Alert, buttonClass, CopyButton, Figures, type Figure } from "@/components/ui";
import { SendList, type SendPerson } from "@/features/resident-messages/components/SendList";
import { StillSending } from "@/features/resident-messages/components/StillSending";
import {
  getMessage,
  getMessageSheet,
  type LeftOut,
  type SheetPerson,
} from "@/features/resident-messages/queries";
import { canGoToEveryone, renderMessage } from "@/features/resident-messages/render";
import { pushKeys } from "@/features/push/config";
import { requireActiveHostel } from "@/lib/hostels/active";
import { smsProvider } from "@/lib/sms/provider";
import { createClient } from "@/lib/supabase/server";
import { uuid } from "@/lib/validation";
import { whatsappLink } from "@/lib/whatsapp";

export const metadata: Metadata = { title: "Send a message" };

const at = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});
/** Long enough for the phones of a large hostel; after that it is not coming. */
const SENDING_MS = 60_000;

const LEFT_OUT: Record<LeftOut, string> = {
  left: "Not sent: has left",
  paid: "Not sent: has paid",
  waiting: "Not sent: payment waiting to be confirmed",
  changed: "Not sent: no longer fits this message",
  reminded: "Not sent: already reminded today",
};
const SMS: Record<NonNullable<SheetPerson["sms"]>, string> = {
  sent: "SMS sent",
  waiting: "SMS waiting",
  failed: "SMS failed",
  expired: "SMS not sent in time",
  cancelled: "SMS stopped: has paid",
};

/** What the app did for one person, in the order it was tried. */
function done(person: SheetPerson, smsTest: boolean): string[] {
  const list: string[] = [];
  if (person.onPage)
    list.push(person.hadPage ? "On their page" : "On their page, no link given yet");
  if (person.push === "sent") list.push("Phone notification sent");
  if (person.push === "failed") list.push("Phone notification failed");
  if (person.sms)
    list.push(
      smsTest && person.sms === "sent" ? "SMS written to the test log, not sent" : SMS[person.sms],
    );
  return list;
}

const count = (people: readonly SheetPerson[], fits: (person: SheetPerson) => unknown) =>
  people.filter(fits).length;

/**
 * What happened to one message, person by person. Only a message with the link
 * to their page is sent by hand, on WhatsApp.
 */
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
  const fees = message.kind !== "general";
  // For trying things out: SMS is written to the log and nothing leaves.
  const smsTest = smsProvider()?.name === "log";
  const aboutMoney =
    message.audience === "owing" ||
    message.audience === "overdue" ||
    message.body.includes("{amount}");
  const people: SendPerson[] = sheet.map((person) => ({
    id: person.id,
    name: person.fullName,
    room: person.roomNumber,
    phone: person.phone,
    text:
      renderMessage(message.body, hostel.name, {
        ...person,
        owed: fees ? person.feeAmount : person.owed,
        due: person.feeDue,
      }) + (fees && !message.body.includes("{link}") ? `\nYour page: ${person.link}` : ""),
    state: person.openedAt ? "opened" : person.skipped ? "skipped" : "waiting",
    openedBy: person.openedBy,
    passOver: person.leftOut
      ? LEFT_OUT[person.leftOut]
      : !person.here
        ? "Has left"
        : aboutMoney && person.owed === 0
          ? person.waiting > 0
            ? "Payment waiting to be confirmed"
            : "Has paid since"
          : null,
    // Nobody is asked for money they do not owe.
    closed: !person.here || (aboutMoney && person.owed === 0),
    done: done(person, smsTest),
  }));
  const figures: Figure[] = [
    { label: "On their page", value: String(count(sheet, (person) => person.onPage)) },
  ];
  if (pushKeys()) {
    const failed = count(sheet, (person) => person.push === "failed");
    figures.push({
      label: "Phone notification sent",
      value: String(count(sheet, (person) => person.push === "sent")),
      note: failed > 0 ? `${failed} failed` : "Only phones that turned it on",
    });
  }
  if (sheet.some((person) => person.sms)) {
    const waiting = count(sheet, (person) => person.sms === "waiting");
    const failed = count(sheet, (person) => person.sms === "failed" || person.sms === "expired");
    figures.push({
      label: smsTest ? "SMS in the test log, not sent" : "SMS sent",
      value: String(count(sheet, (person) => person.sms === "sent")),
      note: [waiting > 0 && `${waiting} waiting`, failed > 0 && `${failed} failed`]
        .filter(Boolean)
        .join(", "),
    });
  }
  const leftOut = count(sheet, (person) => person.leftOut);
  if (leftOut > 0) figures.push({ label: "Not sent", value: String(leftOut) });
  const byApp = sheet.some((person) => person.onPage);
  const noLink = count(sheet, (person) => person.onPage && !person.hadPage);
  const stillSending =
    message.sentAt !== null &&
    Date.now() - new Date(message.sentAt).getTime() < SENDING_MS &&
    sheet.some(
      (person) =>
        (person.onPage && pushKeys() && (person.push === null || person.push === "trying")) ||
        person.sms === "waiting",
    );
  const phones = sheet.flatMap((person) => (person.here && person.phone ? [person.phone] : []));

  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader
        back={{ href: "/messages", label: "All messages" }}
        title={message.title}
        description={`${byApp ? "Sent" : "Written"} ${at.format(new Date(message.createdAt))}${
          message.createdBy ? ` by ${message.createdBy}` : ""
        }`}
      />

      <p className="rounded-lg border border-slate-300 bg-slate-100 p-4 text-sm break-words whitespace-pre-line text-slate-900">
        {shared}
      </p>

      {byApp && (
        <section aria-labelledby="result-heading" className="space-y-3">
          <h2 id="result-heading" className="text-lg font-semibold text-slate-900">
            What happened
          </h2>
          <Figures items={figures} />
          {stillSending && <StillSending />}
          <p className="text-sm text-slate-700">
            {smsTest && sheet.some((person) => person.sms)
              ? "It is on their page. SMS is in test mode, so no SMS left the app."
              : "We know that the app sent it."}{" "}
            We cannot know whether someone has read it.
          </p>
          {noLink > 0 && (
            <Alert tone="warning">
              {noLink === 1 ? "1 person" : `${noLink} people`} cannot see it yet, because they have
              no link to their page. To give them one, choose &ldquo;Send everyone their page
              link&rdquo; in{" "}
              <Link href="/messages" className="font-medium underline">
                Message residents
              </Link>
              .
            </Alert>
          )}
          <ul aria-label="Who it went to" className="divide-y divide-slate-100 panel">
            {people.map((person) => (
              <li key={person.id} className="px-4 py-2 text-sm">
                <span className="block font-medium break-words text-slate-900">
                  {person.name}
                  {person.room && `, ${person.room}`}
                </span>
                <span className="text-xs text-slate-600">
                  {[...person.done, person.passOver].filter(Boolean).join(" · ")}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!byApp && (
        <section aria-labelledby="one-heading" className="space-y-3">
          <h2 id="one-heading" className="text-lg font-semibold text-slate-900">
            Send it on WhatsApp, one by one
          </h2>
          <p className="text-sm text-slate-700">
            Each name opens WhatsApp with the message written, and you tap send. Stop if someone
            asks you to: WhatsApp can restrict numbers that people report.
          </p>
          <SendList messageId={message.id} title={message.title} people={people} />
        </section>
      )}

      {forEveryone && (
        <section aria-labelledby="everyone-heading" className="space-y-3">
          <h2 id="everyone-heading" className="text-lg font-semibold text-slate-900">
            Share it with a group
          </h2>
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
          <details className="text-sm">
            <summary className="flex min-h-11 cursor-pointer items-center font-medium text-brand-700">
              Use a WhatsApp broadcast list
            </summary>
            <div className="space-y-3 pb-2">
              <p className="text-slate-700">Only people who saved your number get a broadcast.</p>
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
      )}
    </div>
  );
}

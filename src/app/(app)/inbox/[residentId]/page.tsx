import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/shell/PageHeader";
import { buttonClass } from "@/components/ui";
import {
  FinishForm,
  KeepFresh,
  MarkRead,
  ResetPinForm,
  SendForm,
} from "@/features/conversations/components/ConversationForms";
import { MessageList } from "@/features/conversations/components/MessageList";
import { getConversation, hasPin } from "@/features/conversations/queries";
import { requireActiveHostel } from "@/lib/hostels/active";
import { createClient } from "@/lib/supabase/server";
import { uuid } from "@/lib/validation";

export const metadata: Metadata = { title: "Messages" };

/** One resident's conversation. Owners also have a private one with them. */
export default async function ConversationPage({
  params,
  searchParams,
}: {
  params: Promise<{ residentId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { user, hostel } = await requireActiveHostel();
  const { residentId } = await params;
  const isOwner = user.role === "owner";
  const wantsPrivate = (await searchParams).with === "owner";
  // Said the same way as a resident who does not exist.
  if (!uuid("Resident").safeParse(residentId).success || (wantsPrivate && !isOwner)) notFound();
  const audience = wantsPrivate ? "owner" : "office";

  const supabase = await createClient();
  const [resident, conversation, pinSet] = await Promise.all([
    supabase
      .from("resident_directory")
      .select("full_name, room_number, bed_label")
      .eq("hostel_id", hostel.id)
      .eq("id", residentId)
      .maybeSingle(),
    getConversation(supabase, hostel.id, residentId, audience),
    audience === "owner" ? hasPin(supabase, residentId) : true,
  ]);
  if (resident.error) throw resident.error;
  if (!resident.data) notFound();
  const name = resident.data.full_name ?? "Resident";
  const { threadId, waiting, messages } = conversation;

  return (
    <div className="max-w-2xl space-y-4">
      <KeepFresh />
      {threadId && conversation.unread && (
        <MarkRead threadId={threadId} latest={messages.at(-1)?.id ?? ""} />
      )}
      <PageHeader
        title={name}
        description={
          resident.data.room_number
            ? `Room ${resident.data.room_number}, bed ${resident.data.bed_label}`
            : "No bed right now. They cannot open their page."
        }
        actions={
          <Link href={`/residents/${residentId}`} className={buttonClass({ variant: "secondary" })}>
            Open their record
          </Link>
        }
      />
      {isOwner && (
        <nav aria-label="Who reads this" className="flex gap-2">
          {[
            { label: "Office", on: audience === "office", to: "office" },
            { label: "Only you", on: audience === "owner", to: "owner" },
          ].map((tab) => (
            <Link
              key={tab.to}
              href={`/inbox/${residentId}?with=${tab.to}`}
              aria-current={tab.on ? "page" : undefined}
              className={buttonClass({ variant: tab.on ? "primary" : "secondary", size: "sm" })}
            >
              {tab.label}
            </Link>
          ))}
        </nav>
      )}
      <p className="text-sm text-slate-600">
        {audience === "owner"
          ? "Staff cannot see this conversation. The resident opens it with a PIN."
          : "All staff of this hostel can read and answer here."}
      </p>

      {messages.length > 0 ? (
        <MessageList messages={messages} reader="hostel" otherName={name} />
      ) : (
        <p className="panel p-4 text-sm text-slate-600">
          Nothing written yet.{pinSet && ` What you send appears on ${name}'s own page.`}
        </p>
      )}

      <section aria-label="Write" className="panel p-4">
        {pinSet ? (
          <SendForm
            key={audience}
            residentId={residentId}
            audience={audience}
            first={messages.length === 0}
          />
        ) : (
          <p className="text-sm text-slate-700">
            {name} has not chosen a PIN yet, so staff could open what you write here. Ask them to
            open their page, then Messages, then Only the owner, and choose one.
          </p>
        )}
      </section>
      <div className="flex flex-wrap items-start gap-3">
        {threadId && waiting && <FinishForm threadId={threadId} />}
        {audience === "owner" && pinSet && (
          <ResetPinForm residentId={residentId} residentName={name} />
        )}
      </div>
    </div>
  );
}

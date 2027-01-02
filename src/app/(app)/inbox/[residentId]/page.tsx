import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/shell/PageHeader";
import { buttonClass, FilterTabs } from "@/components/ui";
import {
  FinishForm,
  KeepFresh,
  MarkRead,
  SendForm,
} from "@/features/conversations/components/ConversationForms";
import { MessageList } from "@/features/conversations/components/MessageList";
import { getConversation } from "@/features/conversations/queries";
import { requireActiveHostel } from "@/lib/hostels/active";
import { createClient } from "@/lib/supabase/server";
import { uuid } from "@/lib/validation";

export const metadata: Metadata = { title: "Messages" };

/**
 * One resident's conversation with the office. Residents once had a private
 * one with the owner too: the owner can still read it where it exists.
 */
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

  const supabase = await createClient();
  const [resident, office, old] = await Promise.all([
    supabase
      .from("resident_directory")
      .select("full_name, room_number, bed_label")
      .eq("hostel_id", hostel.id)
      .eq("id", residentId)
      .maybeSingle(),
    getConversation(supabase, hostel.id, residentId, "office"),
    isOwner ? getConversation(supabase, hostel.id, residentId, "owner") : null,
  ]);
  if (resident.error) throw resident.error;
  if (!resident.data) notFound();
  const name = resident.data.full_name ?? "Resident";
  const oldPrivate = old && old.messages.length > 0 ? old : null;
  const isPrivate = wantsPrivate && oldPrivate !== null;
  const conversation = isPrivate ? oldPrivate : office;
  const { threadId, waiting, messages } = conversation;

  return (
    <div className="max-w-2xl space-y-4">
      <KeepFresh />
      {threadId && conversation.unread && (
        <MarkRead threadId={threadId} latest={messages.at(-1)?.id ?? ""} />
      )}
      <PageHeader
        back={{ href: "/inbox", label: "Inbox" }}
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
      {oldPrivate && (
        <FilterTabs
          label="Who reads this"
          items={[
            {
              label: "Office",
              active: !isPrivate,
              href: `/inbox/${residentId}?with=office`,
            },
            {
              label: "Only you",
              active: isPrivate,
              href: `/inbox/${residentId}?with=owner`,
            },
          ]}
        />
      )}
      <p className="text-sm text-slate-600">
        {isPrivate
          ? "Old private messages. Staff cannot see them."
          : "All staff of this hostel can read and answer here."}
      </p>

      {messages.length > 0 ? (
        <MessageList messages={messages} reader="hostel" otherName={name} />
      ) : (
        <p className="panel p-4 text-sm text-slate-600">
          Nothing written yet. What you send appears on {name}&apos;s own page.
        </p>
      )}

      <section aria-label="Write" className="panel p-4">
        {isPrivate ? (
          <p className="text-sm text-slate-700">
            Residents now write only to the office, and {name} cannot open this conversation any
            more. Reply under Office. All staff can read what you write there.
          </p>
        ) : (
          <SendForm residentId={residentId} audience="office" first={messages.length === 0} />
        )}
      </section>
      {threadId && waiting && <FinishForm threadId={threadId} />}
    </div>
  );
}

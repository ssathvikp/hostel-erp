import "server-only";

import { cookies } from "next/headers";

import { isPastLastPage } from "@/lib/pagination";
import { createAdminClient } from "@/lib/supabase/admin";
import type { createClient } from "@/lib/supabase/server";

import type { Audience, ConversationMessage } from "./options";
import { withPhotoLinks, type MessageRow } from "./photos";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export const INBOX_PAGE_SIZE = 20;
/** As many as the resident's own page shows. */
const MESSAGES_SHOWN = 100;

/** Holds the resident's half hour of access after their PIN. */
export const PIN_COOKIE = "home_pin";

/** Conversations waiting for a reply. For staff, the office's only. */
export async function countWaitingThreads(supabase: Supabase, hostelId: string) {
  const { count, error } = await supabase
    .from("resident_threads")
    .select("id", { count: "exact", head: true })
    .eq("hostel_id", hostelId)
    .eq("waiting", true);
  if (error) throw error;
  return count ?? 0;
}

export interface InboxThread {
  id: string;
  residentId: string;
  residentName: string;
  audience: Audience;
  waiting: boolean;
  unread: boolean;
  lastMessageAt: string;
  last: { fromHostel: boolean; body: string } | null;
}

/**
 * A page of conversations; null when the page is past the end. The database
 * leaves the owner's own out of what staff get.
 */
export async function getInbox(
  supabase: Supabase,
  hostelId: string,
  { waitingOnly, page }: { waitingOnly: boolean; page: number },
): Promise<{ rows: InboxThread[]; total: number } | null> {
  const from = (page - 1) * INBOX_PAGE_SIZE;
  let query = supabase
    .from("resident_threads")
    .select(
      "id, resident_id, audience, waiting, hostel_unread, last_message_at, residents(full_name), resident_thread_messages(sender, body, created_at)",
      { count: "exact" },
    )
    .eq("hostel_id", hostelId)
    .order("created_at", { referencedTable: "resident_thread_messages", ascending: false })
    .limit(1, { referencedTable: "resident_thread_messages" });
  // Waiting: oldest first, so nobody is forgotten.
  if (waitingOnly) query = query.eq("waiting", true);
  const { data, error, count } = await query
    .order("last_message_at", { ascending: waitingOnly })
    .order("id")
    .range(from, from + INBOX_PAGE_SIZE - 1);
  if (isPastLastPage(error)) return null;
  if (error) throw error;
  return {
    total: count ?? 0,
    rows: data.map((row) => {
      const last = row.resident_thread_messages[0];
      return {
        id: row.id,
        residentId: row.resident_id,
        residentName: row.residents?.full_name ?? "Resident",
        audience: row.audience as Audience,
        waiting: row.waiting,
        unread: row.hostel_unread,
        lastMessageAt: row.last_message_at,
        last: last ? { fromHostel: last.sender === "hostel", body: last.body } : null,
      };
    }),
  };
}

export interface Conversation {
  threadId: string | null;
  waiting: boolean;
  unread: boolean;
  messages: ConversationMessage[];
}

/** One resident's conversation, empty if nobody has written yet. */
export async function getConversation(
  supabase: Supabase,
  hostelId: string,
  residentId: string,
  audience: Audience,
): Promise<Conversation> {
  const { data: thread, error } = await supabase
    .from("resident_threads")
    .select("id, waiting, hostel_unread")
    .eq("hostel_id", hostelId)
    .eq("resident_id", residentId)
    .eq("audience", audience)
    .maybeSingle();
  if (error) throw error;
  if (!thread) return { threadId: null, waiting: false, unread: false, messages: [] };
  const { data: rows, error: failed } = await supabase
    .from("resident_thread_messages")
    .select("id, sender, sender_name, body, photo_path, created_at")
    .eq("hostel_id", hostelId)
    .eq("thread_id", thread.id)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(MESSAGES_SHOWN);
  if (failed) throw failed;
  return {
    threadId: thread.id,
    waiting: thread.waiting,
    unread: thread.hostel_unread,
    messages: await withPhotoLinks(supabase.storage, rows.reverse()),
  };
}

/** Whether a resident has the PIN that keeps the owner's messages private. */
export async function hasPin(supabase: Supabase, residentId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("resident_pin_is_set", { p_resident_id: residentId });
  if (error) throw error;
  return data;
}

/**
 * The resident's side of a conversation, or null when their PIN is needed.
 * They have no account, so the database checks the link and the PIN session.
 */
export async function getHomeConversation(
  token: string,
  audience: Audience,
): Promise<ConversationMessage[] | null> {
  const admin = createAdminClient();
  const session = (await cookies()).get(PIN_COOKIE)?.value ?? "";
  if (audience === "owner" && !session) return null;
  const { data, error } = await admin.rpc("resident_home_thread", {
    p_token: token,
    p_audience: audience,
    p_session: session,
  });
  if (error?.hint === "pin_needed") return null;
  if (error) throw error;
  return withPhotoLinks(admin.storage, data as unknown as MessageRow[]);
}

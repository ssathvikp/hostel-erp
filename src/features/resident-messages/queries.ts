import "server-only";

import { messageState, type MessageState } from "@/features/messages/options";
import { siteUrl } from "@/lib/payments/config";
import { fetchAllPages } from "@/lib/pagination";
import type { createClient } from "@/lib/supabase/server";

import type { MessageAudience, MessageKind } from "./render";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type FeeGroup = Exclude<MessageKind, "general"> | "waiting";

export interface AudiencePerson {
  id: string;
  fullName: string;
  roomId: string;
  roomNumber: string;
  floor: number;
  /** Has a link to their own page. */
  hasPage: boolean;
  owed: number;
  /** Cheques and UPI payments still to be confirmed. */
  waiting: number;
  /** The one fee message that fits them today, and what it is about. */
  feeGroup: FeeGroup | null;
  feeAmount: number;
  feeDue: string | null;
  feeLate: boolean;
  remindedAt: string | null;
}

/** Everyone with a bed today, and where they stand with their bills. */
export async function getMessagePeople(
  supabase: Supabase,
  hostelId: string,
): Promise<AudiencePerson[]> {
  const rows = await fetchAllPages((first, last) =>
    supabase.rpc("mass_message_people", { p_hostel_id: hostelId }).range(first, last),
  );
  return rows.map((row) => ({
    id: row.resident_id,
    fullName: row.full_name,
    roomId: row.room_id,
    roomNumber: row.room_number,
    floor: row.floor,
    hasPage: row.has_page,
    owed: row.owed,
    waiting: row.waiting,
    // The generated types do not know that these can be empty.
    feeGroup: row.fee_group as FeeGroup | null,
    feeAmount: (row.fee_amount as number | null) ?? 0,
    feeDue: row.fee_due as string | null,
    feeLate: row.fee_late,
    remindedAt: row.reminded_at as string | null,
  }));
}

export async function getRecentMessages(supabase: Supabase, hostelId: string) {
  const { data, error } = await supabase.rpc("resident_message_list", { p_hostel_id: hostelId });
  if (error) throw error;
  return data;
}

export interface ResidentMessage {
  id: string;
  title: string;
  body: string;
  kind: MessageKind;
  audience: MessageAudience;
  createdAt: string;
  createdBy: string | null;
  /** When the app sent it; null for one that was only ever sent by hand. */
  sentAt: string | null;
}

export async function getMessage(
  supabase: Supabase,
  hostelId: string,
  id: string,
): Promise<ResidentMessage | null> {
  const { data, error } = await supabase
    .from("resident_messages")
    .select("id, title, body, kind, audience, created_at, created_by_name, sent_at")
    .eq("hostel_id", hostelId)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return (
    data && {
      id: data.id,
      title: data.title,
      body: data.body,
      kind: data.kind as MessageKind,
      audience: data.audience as MessageAudience,
      createdAt: data.created_at,
      createdBy: data.created_by_name,
      sentAt: data.sent_at,
    }
  );
}

export type LeftOut = "left" | "paid" | "waiting" | "changed" | "reminded";

export interface SheetPerson {
  id: string;
  fullName: string;
  roomNumber: string;
  phone: string | null;
  owed: number;
  waiting: number;
  feeGroup: FeeGroup | null;
  feeAmount: number;
  feeDue: string | null;
  link: string;
  /** Still has a bed. */
  here: boolean;
  openedAt: string | null;
  openedBy: string | null;
  skipped: boolean;
  /** What the message asked for when it was sent. */
  amount: number | null;
  leftOut: LeftOut | null;
  hadPage: boolean;
  onPage: boolean;
  push: "off" | "trying" | "sent" | "failed" | null;
  sms: MessageState | null;
}

/** The people on a message: what happened, with phone, dues and link as they are now. */
export async function getMessageSheet(
  supabase: Supabase,
  messageId: string,
): Promise<SheetPerson[]> {
  const rows = await fetchAllPages((first, last) =>
    supabase.rpc("resident_message_sheet", { p_message_id: messageId }).range(first, last),
  );
  return rows.map((row) => ({
    id: row.resident_id,
    fullName: row.full_name,
    // The generated types do not know that these can be empty.
    roomNumber: (row.room_number as string | null) ?? "",
    phone: row.phone as string | null,
    owed: row.owed,
    waiting: row.waiting,
    feeGroup: row.fee_group as FeeGroup | null,
    feeAmount: (row.fee_amount as number | null) ?? 0,
    feeDue: row.fee_due as string | null,
    link: row.link_token ? `${siteUrl()}/home/${row.link_token}` : "",
    here: row.here,
    openedAt: row.opened_at as string | null,
    openedBy: row.opened_by_name as string | null,
    skipped: Boolean(row.skipped_at),
    amount: row.amount as number | null,
    leftOut: row.left_out as LeftOut | null,
    hadPage: Boolean(row.had_page),
    onPage: Boolean(row.in_app_at),
    push: row.push_state as SheetPerson["push"],
    sms: row.sms_expires_at
      ? messageState({
          sent_at: row.sms_sent_at,
          cancelled_at: row.sms_cancelled_at,
          expires_at: row.sms_expires_at,
          attempts: row.sms_attempts,
        })
      : null,
  }));
}

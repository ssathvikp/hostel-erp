import "server-only";

import { siteUrl } from "@/lib/payments/config";
import { fetchAllPages } from "@/lib/pagination";
import type { createClient } from "@/lib/supabase/server";

import type { MessageAudience } from "./render";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export interface AudiencePerson {
  id: string;
  fullName: string;
  roomId: string;
  roomNumber: string;
  floor: number;
  hasPhone: boolean;
  owed: number;
  overdue: boolean;
}

/** Everyone with a bed today, for choosing who gets a message. */
export async function getMessagePeople(
  supabase: Supabase,
  hostelId: string,
): Promise<AudiencePerson[]> {
  const rows = await fetchAllPages((first, last) =>
    supabase
      .rpc("message_audience", { p_hostel_id: hostelId, p_audience: "everyone" })
      .range(first, last),
  );
  return rows.map((row) => ({
    id: row.resident_id,
    fullName: row.full_name,
    roomId: row.room_id,
    roomNumber: row.room_number,
    floor: row.floor,
    hasPhone: row.has_phone,
    owed: row.owed,
    overdue: row.overdue,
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
  audience: MessageAudience;
  createdAt: string;
  createdBy: string | null;
}

export async function getMessage(
  supabase: Supabase,
  hostelId: string,
  id: string,
): Promise<ResidentMessage | null> {
  const { data, error } = await supabase
    .from("resident_messages")
    .select("id, title, body, audience, created_at, created_by_name")
    .eq("hostel_id", hostelId)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return (
    data && {
      id: data.id,
      title: data.title,
      body: data.body,
      audience: data.audience as MessageAudience,
      createdAt: data.created_at,
      createdBy: data.created_by_name,
    }
  );
}

export interface SheetPerson {
  id: string;
  fullName: string;
  roomNumber: string;
  phone: string | null;
  owed: number;
  link: string;
  /** Still has a bed. */
  here: boolean;
  openedAt: string | null;
  openedBy: string | null;
  skipped: boolean;
}

/** The people on a message, with phone, dues and link as they are now. */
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
    link: row.link_token ? `${siteUrl()}/home/${row.link_token}` : "",
    here: row.here,
    openedAt: row.opened_at as string | null,
    openedBy: row.opened_by_name as string | null,
    skipped: Boolean(row.skipped_at),
  }));
}

import "server-only";

import type { SmsKind } from "@/lib/sms/messages";
import { isPastLastPage } from "@/lib/pagination";
import type { createClient } from "@/lib/supabase/server";

import { MAX_SEND_ATTEMPTS, messageState, type MessageState } from "./options";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export interface MessageSettings {
  fee_reminders: boolean;
  remind_days_before: number;
  overdue_every_days: number;
  overdue_max: number;
  receipts: boolean;
  stay_messages: boolean;
  owner_stay_emails: boolean;
  escalation_alerts: boolean;
}

/** The database's own defaults, for a hostel that has never saved any. */
const DEFAULTS: MessageSettings = {
  fee_reminders: false,
  remind_days_before: 3,
  overdue_every_days: 7,
  overdue_max: 3,
  receipts: false,
  stay_messages: false,
  owner_stay_emails: false,
  escalation_alerts: true,
};

export async function getMessageSettings(
  supabase: Supabase,
  hostelId: string,
): Promise<MessageSettings> {
  const { data, error } = await supabase
    .from("message_settings")
    .select(
      "fee_reminders, remind_days_before, overdue_every_days, overdue_max, receipts, stay_messages, owner_stay_emails, escalation_alerts",
    )
    .eq("hostel_id", hostelId)
    .maybeSingle();
  if (error) throw error;
  return data ?? DEFAULTS;
}

export const MESSAGE_PAGE_SIZE = 25;

export interface MessageRow {
  id: string;
  kind: SmsKind;
  phone: string;
  preview: string;
  createdAt: string;
  sentAt: string | null;
  lastError: string | null;
  state: MessageState;
}

/** The hostel's SMS log, newest first; null when the page is past the end. */
export async function getMessages(
  supabase: Supabase,
  hostelId: string,
  { problems, page }: { problems: boolean; page: number },
): Promise<{ rows: MessageRow[]; total: number } | null> {
  const from = (page - 1) * MESSAGE_PAGE_SIZE;
  let query = supabase
    .from("sms_outbox")
    .select(
      "id, kind, to_phone, preview, created_at, sent_at, expires_at, cancelled_at, attempts, last_error",
      {
        count: "exact",
      },
    )
    .eq("hostel_id", hostelId)
    .neq("kind", "resident_code");
  if (problems) {
    query = query
      .is("sent_at", null)
      .is("cancelled_at", null)
      .or(`attempts.gte.${MAX_SEND_ATTEMPTS},expires_at.lte.${new Date().toISOString()}`);
  }
  const { data, error, count } = await query
    .order("created_at", { ascending: false })
    .order("id")
    .range(from, from + MESSAGE_PAGE_SIZE - 1);
  if (isPastLastPage(error)) return null;
  if (error) throw error;
  return {
    total: count ?? 0,
    rows: data.map((row) => ({
      id: row.id,
      kind: row.kind as SmsKind,
      phone: row.to_phone,
      preview: row.preview,
      createdAt: row.created_at,
      sentAt: row.sent_at,
      lastError: row.last_error,
      state: messageState(row),
    })),
  };
}

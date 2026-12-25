import type { BadgeTone } from "@/components/ui";
import type { SmsKind } from "@/lib/sms/messages";

export const MESSAGE_KIND_LABELS: Record<SmsKind, string> = {
  resident_code: "One-time code",
  complaint_update: "Complaint update",
  fee_due: "Fee reminder",
  fee_overdue: "Overdue reminder",
  payment_receipt: "Payment receipt",
  stay_started: "Bed given",
  stay_ended: "Bed left",
  complaint_overdue: "Overdue job (to worker)",
};

export const MESSAGE_STATES = ["sent", "waiting", "failed", "expired", "cancelled"] as const;
export type MessageState = (typeof MESSAGE_STATES)[number];

export const MESSAGE_STATE_LABELS: Record<MessageState, string> = {
  sent: "Sent",
  waiting: "Waiting",
  failed: "Failed",
  expired: "Not sent in time",
  cancelled: "No longer needed",
};

export const MESSAGE_STATE_TONES: Record<MessageState, BadgeTone> = {
  sent: "success",
  waiting: "info",
  failed: "danger",
  expired: "warning",
  cancelled: "neutral",
};

/** After this many tries a message is left until someone sends it again. */
export const MAX_SEND_ATTEMPTS = 5;

export function messageState(
  row: {
    sent_at: string | null;
    cancelled_at: string | null;
    expires_at: string;
    attempts: number;
  },
  now = new Date(),
): MessageState {
  if (row.sent_at) return "sent";
  if (row.cancelled_at) return "cancelled";
  if (row.attempts >= MAX_SEND_ATTEMPTS) return "failed";
  if (new Date(row.expires_at) <= now) return "expired";
  return "waiting";
}

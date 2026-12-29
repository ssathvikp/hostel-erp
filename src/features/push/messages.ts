/**
 * What a notification says. It shows on a locked phone that others can see,
 * so there is never a name, an amount or what a message is about. The
 * hostel's name is the title. A private message from the owner is sent as an
 * ordinary one: whoever holds the resident's link can turn these on, and the
 * page itself says nothing of it until the PIN is entered.
 */
export const RESIDENT_NOTIFICATIONS = {
  notice: { text: "New notice", view: "notices" },
  menu: { text: "New food menu", view: "menu" },
  message: { text: "New message", view: "messages" },
  complaint_resolved: { text: "Is your complaint fixed? Tell the hostel.", view: "complaints" },
  payment_confirmed: { text: "Your payment is confirmed", view: "rent" },
  payment_rejected: { text: "The hostel has a question about your payment", view: "rent" },
  leaving_confirmed: { text: "The hostel confirmed the day you leave", view: "leaving" },
  rent_soon: { text: "Your rent is due in 3 days", view: "rent" },
  rent_today: { text: "Your rent is due today", view: "rent" },
  rent_late: { text: "Reminder about your rent", view: "rent" },
} as const;
export type ResidentNotification = keyof typeof RESIDENT_NOTIFICATIONS;

/** For the owner and staff. The office works in English. */
export const MEMBER_NOTIFICATIONS = {
  message: { text: "New message from a resident", path: "/inbox" },
  private_message: { text: "New private message", path: "/inbox" },
  complaint: { text: "New complaint", path: "/complaints" },
  complaint_reopened: { text: "A resident says a complaint is not fixed", path: "/complaints" },
  leaving: { text: "A resident is leaving", path: "/occupancy" },
  claim: { text: "A payment to confirm", path: "/fees/upi" },
} as const;
export type MemberNotification = keyof typeof MEMBER_NOTIFICATIONS;

/**
 * The text of every SMS (E15-T3, T4, EP-11). Indian operators deliver
 * only messages that match a DLT-registered template word for word, with
 * {#var#} where the variables go, so the templates live here in one place:
 * register exactly these texts (docs/messages.md).
 */

export const SMS_TEMPLATES = {
  resident_code:
    "{#var#} is your code to report a problem at {#var#}. It expires in 10 minutes. Do not share it. - Hostel ERP",
  complaint_update: "Complaint #{#var#} at {#var#}: {#var#}. Track it: {#var#} - Hostel ERP",
  fee_due: "{#var#} is due at {#var#} on {#var#}. Please pay on time. - Hostel ERP",
  fee_overdue:
    "{#var#} is overdue at {#var#} since {#var#}. Please pay now or speak to the office. - Hostel ERP",
  payment_receipt:
    "Received {#var#} at {#var#}. Receipt {#var#}. Balance due: {#var#}. - Hostel ERP",
  stay_started: "Your bed at {#var#} is {#var#} from {#var#}. - Hostel ERP",
  stay_ended: "Your stay at {#var#} in bed {#var#} ends on {#var#}. - Hostel ERP",
  complaint_overdue:
    "Complaint #{#var#} at {#var#} is overdue: {#var#}. Please attend to it today. - Hostel ERP",
} as const;

export type SmsKind = keyof typeof SMS_TEMPLATES;

/** Fills a template's {#var#} slots in order. */
export function fillTemplate(kind: SmsKind, variables: readonly string[]): string {
  let index = 0;
  return SMS_TEMPLATES[kind].replace(/\{#var#\}/g, () => variables[index++] ?? "");
}

/** The status link in a complaint update, from the stored status token. */
export function statusUrl(siteUrl: string, token: string): string {
  return `${siteUrl.replace(/\/+$/, "")}/c/${token}`;
}

/** The variables a queued message is sent with. Only a complaint update changes on the way out. */
export function outgoingVariables(
  kind: SmsKind,
  stored: readonly string[],
  siteUrl: string,
): string[] {
  return kind === "complaint_update" ? updateVariables(stored, siteUrl) : [...stored];
}

/** Variables for a complaint update as sent: the token becomes the full link. */
export function updateVariables(stored: readonly string[], siteUrl: string): string[] {
  const [number, hostel, step, token] = stored;
  return [
    number,
    hostel,
    step === "received" ? "received, we will update you" : step,
    statusUrl(siteUrl, token),
  ];
}

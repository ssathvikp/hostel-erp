import type { MessageAudience, MessageKind } from "./render";

export interface MessageTemplate {
  label: string;
  title: string;
  body: string;
  audience?: MessageAudience;
}

/** Ready-made texts to start from. */
export const MESSAGE_TEMPLATES: readonly MessageTemplate[] = [
  {
    label: "Send everyone their page link",
    title: "Your own page",
    body: "Hello {name}, this is your own page for {hostel}: your rent, the food menu, notices, and where to report a problem. Please keep the link to yourself.\n{link}",
    audience: "everyone",
  },
  {
    label: "Water or power cut",
    title: "Water or power cut",
    body: "{hostel}: there will be no water tomorrow from 10 am to 1 pm because of repair work. Please store what you need.",
  },
  {
    label: "Holiday",
    title: "Holiday",
    body: "{hostel}: tomorrow is a holiday. Lunch will be served from 12:30 pm. The office is closed.",
  },
  { label: "Blank", title: "", body: "" },
];

/** The two messages about money. Each opens with its people already chosen. */
export const FEE_MESSAGES: Record<
  Exclude<MessageKind, "general">,
  { button: string; title: string; about: string; body: string }
> = {
  fee_reminder: {
    button: "Send fee reminder",
    title: "Fee reminder",
    about: "For residents whose bill is not paid yet, and not late.",
    body: "Hello {name}, a gentle reminder: your fee of {amount} at {hostel} is due on {date}. Thank you.",
  },
  fee_pending: {
    button: "Send pending fee message",
    title: "Pending fee",
    about: "For residents whose payment is late, or who have paid only a part.",
    body: "Hello {name}, {amount} of your fee at {hostel} is still to be paid. Due date: {date}. Please pay it, or speak to the office. If you have already paid, please tell us.",
  },
};

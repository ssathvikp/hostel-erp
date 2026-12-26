import type { MessageAudience } from "./render";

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
    label: "Fee reminder",
    title: "Fee reminder",
    body: "Hello {name}, {amount} is due for room {room} at {hostel}. You can see it and pay here:\n{link}\nIf you have already paid, please tell us on that page.",
    audience: "owing",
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

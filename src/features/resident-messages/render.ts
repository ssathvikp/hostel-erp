import { formatPaise } from "@/lib/money";

/** A fee message is about one amount and its due date; a general one is about anything. */
export const MESSAGE_KINDS = ["general", "fee_reminder", "fee_pending"] as const;
export type MessageKind = (typeof MESSAGE_KINDS)[number];

/**
 * Filled in for each resident. `{hostel}` is the same for everyone, and only
 * a fee message has a `{date}`. The database fills in the same fields when it
 * sends (private.fill_message).
 */
export const MESSAGE_FIELDS = ["name", "room", "amount", "date", "link", "hostel"] as const;
type Field = (typeof MESSAGE_FIELDS)[number];
const SHARED_FIELDS: readonly string[] = ["hostel"];

export const MESSAGE_AUDIENCES = [
  "everyone",
  "floor",
  "room",
  "owing",
  "overdue",
  "chosen",
] as const;
export type MessageAudience = (typeof MESSAGE_AUDIENCES)[number];

export interface MessagePerson {
  fullName: string;
  roomNumber: string;
  /** What the message asks for, in paise. */
  owed: number;
  /** When that is or was due, `YYYY-MM-DD`. */
  due?: string | null;
  /** The address of their own page. */
  link: string;
}

const shortDay = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** `2027-01-05` as "5 Jan 2027", the way the database writes it. */
export function formatDue(date: string): string {
  return shortDay.format(new Date(`${date}T00:00:00Z`)).replace("Sept", "Sep");
}

const FIELD = /\{([^{}\s]*)\}/g;

/**
 * Fills the message in for one person. One pass over the text, so a name
 * that itself contains "{amount}" is left as it is.
 */
export function renderMessage(body: string, hostel: string, person?: MessagePerson): string {
  const values: Partial<Record<Field, string>> = { hostel };
  if (person) {
    values.name = person.fullName.trim().split(/\s+/)[0];
    values.room = person.roomNumber;
    values.amount = formatPaise(person.owed);
    values.link = person.link;
    if (person.due) values.date = formatDue(person.due);
  }
  return body.replace(FIELD, (whole, name: string) => values[name as Field] ?? whole);
}

const fieldsIn = (body: string) => [...body.matchAll(FIELD)].map((match) => match[1]);

/** Fields in the text that this app cannot fill in, e.g. "{nmae}". */
export function unknownFields(body: string, kind: MessageKind = "general"): string[] {
  const known: readonly string[] = MESSAGE_FIELDS.filter(
    (field) => field !== "date" || kind !== "general",
  );
  return [...new Set(fieldsIn(body).filter((name) => !known.includes(name)))];
}

export const unknownFieldMessage = (field: string) =>
  `{${field}} is not something we can fill in. Use the buttons below the message.`;

/** Whether each person gets a different text. */
export function usesPersonalFields(body: string): boolean {
  return fieldsIn(body).some((name) => !SHARED_FIELDS.includes(name));
}

/**
 * Whether the message may go to a group or the notice board. Not when it is
 * filled in for each person, and not when it is for people who were picked or
 * who owe money: a group would learn who that is.
 */
export function canGoToEveryone(message: { body: string; audience: MessageAudience }): boolean {
  return (
    !usesPersonalFields(message.body) &&
    message.audience !== "chosen" &&
    message.audience !== "owing" &&
    message.audience !== "overdue"
  );
}

/** What the hostel sees in its own list: the first line, without the fields. */
export function titleFrom(body: string): string {
  const line =
    body
      .split("\n")
      .map((text) =>
        text
          .replace(FIELD, "")
          .replace(/\s+/g, " ")
          .replace(/^[\s:,.-]+/, "")
          .trim(),
      )
      .find(Boolean) ?? "Message";
  const letters = [...line];
  return letters.length > 60 ? `${letters.slice(0, 59).join("").trim()}…` : line;
}

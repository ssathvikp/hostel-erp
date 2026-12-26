import { formatPaise } from "@/lib/money";

/** Filled in for each resident. `{hostel}` is the same for everyone. */
export const MESSAGE_FIELDS = ["name", "room", "amount", "link", "hostel"] as const;
type Field = (typeof MESSAGE_FIELDS)[number];
const SHARED_FIELDS: readonly string[] = ["hostel"];

export const MESSAGE_AUDIENCES = ["everyone", "floor", "room", "owing", "overdue"] as const;
export type MessageAudience = (typeof MESSAGE_AUDIENCES)[number];

export interface MessagePerson {
  fullName: string;
  roomNumber: string;
  /** What they owe, in paise. */
  owed: number;
  /** The address of their own page. */
  link: string;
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
  }
  return body.replace(FIELD, (whole, name: string) => values[name as Field] ?? whole);
}

const fieldsIn = (body: string) => [...body.matchAll(FIELD)].map((match) => match[1]);

/** Fields in the text that this app cannot fill in, e.g. "{nmae}". */
export function unknownFields(body: string): string[] {
  const known: readonly string[] = MESSAGE_FIELDS;
  return [...new Set(fieldsIn(body).filter((name) => !known.includes(name)))];
}

/** Whether each person gets a different text. */
export function usesPersonalFields(body: string): boolean {
  return fieldsIn(body).some((name) => !SHARED_FIELDS.includes(name));
}

/**
 * Whether the message may go to a group or the notice board. Not when it is
 * filled in for each person, and not when it is about who owes money: a
 * group would learn who that is.
 */
export function canGoToEveryone(message: { body: string; audience: MessageAudience }): boolean {
  return (
    !usesPersonalFields(message.body) &&
    message.audience !== "owing" &&
    message.audience !== "overdue"
  );
}

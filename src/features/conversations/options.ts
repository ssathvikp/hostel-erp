/** Who reads a conversation: all of the hostel's staff, or its owner alone. */
export const AUDIENCES = ["office", "owner"] as const;
export type Audience = (typeof AUDIENCES)[number];

export const isAudience = (value: unknown): value is Audience =>
  AUDIENCES.includes(value as Audience);

export const MESSAGE_MAX_LENGTH = 2000;

export interface ConversationMessage {
  id: string;
  sender: "resident" | "hostel";
  senderName: string | null;
  body: string;
  photoUrl: string | null;
  createdAt: string;
}

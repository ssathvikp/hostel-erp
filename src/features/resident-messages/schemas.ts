import { z } from "zod";

import { requiredText, uuid } from "@/lib/validation";

import { MESSAGE_AUDIENCES, unknownFields } from "./render";

export const messageSchema = z
  .object({
    title: requiredText("Title", 80),
    body: z
      .string({ error: "Write the message" })
      // Browsers send line breaks as \r\n.
      .transform((value) => value.replace(/\r\n?/g, "\n").trim())
      .pipe(
        z
          .string()
          .min(1, { error: "Write the message" })
          .max(1000, { error: "Keep it under 1000 characters" }),
      )
      .superRefine((value, context) => {
        const unknown = unknownFields(value);
        if (unknown.length > 0) {
          context.addIssue({
            code: "custom",
            message: `{${unknown[0]}} is not something we can fill in. Use the buttons below the message.`,
          });
        }
      }),
    audience: z.enum(MESSAGE_AUDIENCES, { error: "Choose who gets it" }),
    floor: z.string().optional(),
    room: z.string().optional(),
  })
  .transform((value, context) => {
    const chosen =
      value.audience === "floor" ? value.floor : value.audience === "room" ? value.room : null;
    if (chosen === undefined || chosen === "") {
      context.addIssue({
        code: "custom",
        path: [value.audience],
        message: `Choose a ${value.audience}`,
      });
      return z.NEVER;
    }
    return { title: value.title, body: value.body, audience: value.audience, value: chosen };
  });

export const markSchema = z.object({
  messageId: uuid("Message"),
  residentId: uuid("Resident"),
  state: z.enum(["opened", "skipped", "undo"]),
});
export type MarkState = z.output<typeof markSchema>["state"];

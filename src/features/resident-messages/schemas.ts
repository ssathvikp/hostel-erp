import { z } from "zod";

import { uuid } from "@/lib/validation";

import {
  MESSAGE_AUDIENCES,
  MESSAGE_KINDS,
  titleFrom,
  unknownFieldMessage,
  unknownFields,
} from "./render";

const ids = (label: string) =>
  z
    .string()
    .optional()
    .transform((value) => (value ? value.split(",") : []))
    .pipe(z.array(uuid(label)).max(5000));

const tick = z
  .literal("on")
  .optional()
  .transform((value) => value === "on");

export const messageSchema = z
  .object({
    /** Made when the sender reaches the last step, so a second tap is the same message. */
    request_id: uuid("Request"),
    kind: z.enum(MESSAGE_KINDS),
    title: z.string().trim().max(80).optional(),
    body: z
      .string({ error: "Write the message" })
      // Browsers send line breaks as \r\n.
      .transform((value) => value.replace(/\r\n?/g, "\n").trim())
      .pipe(
        z
          .string()
          .min(1, { error: "Write the message" })
          .max(1000, { error: "Keep it under 1000 characters" }),
      ),
    audience: z.enum(MESSAGE_AUDIENCES, { error: "Choose who gets it" }),
    floor: z.string().optional(),
    room: z.string().optional(),
    residents: ids("Resident").refine((list) => list.length > 0, {
      error: "Choose at least one person",
    }),
    /** Already reminded today, and ticked again on purpose. */
    again: ids("Resident"),
    sms: tick,
    repeat: tick,
  })
  .transform(({ floor, room, ...value }, context) => {
    const [unknown] = unknownFields(value.body, value.kind);
    if (unknown !== undefined) {
      context.addIssue({
        code: "custom",
        path: ["body"],
        message: unknownFieldMessage(unknown),
      });
    }
    const chosen = value.audience === "floor" ? floor : value.audience === "room" ? room : null;
    if (chosen === undefined || chosen === "") {
      context.addIssue({
        code: "custom",
        path: [value.audience],
        message: `Choose a ${value.audience}`,
      });
      return z.NEVER;
    }
    return { ...value, title: value.title || titleFrom(value.body), value: chosen };
  });

export const markSchema = z.object({
  messageId: uuid("Message"),
  residentId: uuid("Resident"),
  state: z.enum(["opened", "skipped", "undo"]),
});
export type MarkState = z.output<typeof markSchema>["state"];

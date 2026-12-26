import { z } from "zod";

import { isoDate, requiredText, rupees, todayIst, uuid } from "@/lib/validation";

export const upiId = z
  .string({ error: "Enter the UPI ID" })
  .trim()
  .toLowerCase()
  .min(1, { error: "Enter the UPI ID" })
  .regex(/^[a-z0-9._-]{2,255}@[a-z][a-z0-9]{1,63}$/, {
    error: "Enter a UPI ID such as sunrisepg@okaxis",
  });

/** The number every UPI app shows for a payment, also called the UTR. */
export const upiReference = z
  .string({ error: "Enter the UPI reference" })
  .transform((value) => value.replace(/[\s-]/g, ""))
  .refine((value) => /^\d{12}$/.test(value), {
    error: "The UPI reference is 12 digits. Your UPI app may call it UTR.",
  });

const paidOn = isoDate("Date").refine((value) => value <= todayIst(), {
  error: "The date cannot be in the future",
});

export const upiAccountSchema = z.object({
  vpa: upiId,
  payee_name: requiredText("Name", 60),
  enabled: z.literal("on").optional(),
});

export const claimSchema = z.object({
  token: z.string(),
  amount: rupees("Amount"),
  paid_on: paidOn,
  reference: upiReference,
});

export const confirmClaimSchema = z.object({
  id: uuid("Payment"),
  amount: rupees("Amount"),
  paid_on: paidOn,
  reference: upiReference,
});

export const rejectClaimSchema = z.object({
  id: uuid("Payment"),
  reason: z
    .string({ error: "Say why" })
    .trim()
    .min(3, { error: "Say why" })
    .max(300, { error: "Keep it under 300 characters" }),
});

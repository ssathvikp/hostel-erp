"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { actionContext, ruleFailure } from "@/lib/actions";
import { formatPaise } from "@/lib/money";
import {
  formFailure,
  formSuccess,
  formValues,
  isoDate,
  optional,
  requiredText,
  rupees,
  todayIst,
  uuid,
  validateFormData,
  type FormState,
} from "@/lib/validation";

import { EXPENSE_CATEGORIES, EXPENSE_MODES } from "./options";

const RULES: Record<string, string> = {
  expense_future: "The date cannot be in the future.",
  expense_void: "This expense is already void.",
};

const expenseSchema = z
  .object({
    category: z.enum(EXPENSE_CATEGORIES, { error: "Choose what it was for" }),
    amount: rupees("Amount", { max: 1_00_00_000 }),
    spent_on: isoDate("Date").refine((value) => value <= todayIst(), {
      error: "Date cannot be in the future",
    }),
    paid_to: optional(requiredText("Paid to", 120)),
    staff_record_id: optional(uuid("Staff member")),
    mode: z.enum(EXPENSE_MODES, { error: "Choose how it was paid" }),
    reference: optional(requiredText("Reference", 100)),
    note: optional(requiredText("Note", 500)),
  })
  .refine((expense) => expense.category !== "salary" || expense.staff_record_id !== null, {
    error: "Choose who was paid",
    path: ["staff_record_id"],
  })
  .transform((expense) => ({
    ...expense,
    staff_record_id: expense.category === "salary" ? expense.staff_record_id : null,
  }));

export async function recordExpense(_previous: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData, [
    "category",
    "amount",
    "spent_on",
    "paid_to",
    "staff_record_id",
    "mode",
    "reference",
    "note",
  ]);
  const context = await actionContext(["owner", "staff"], values);
  if (!context.ok) return context.state;
  const parsed = validateFormData(expenseSchema, formData);
  if (!parsed.ok) return formFailure(undefined, values, parsed.fieldErrors);
  if (parsed.data.category === "salary" && context.user.role !== "owner") {
    return formFailure("Only the owner records salaries.", values);
  }

  const { error } = await context.supabase
    .from("expenses")
    .insert({ ...parsed.data, hostel_id: context.hostel.id });
  if (error) return ruleFailure("recordExpense", error, RULES, values);
  revalidatePath("/expenses");
  return formSuccess(`${formatPaise(parsed.data.amount)} recorded.`);
}

/** Voids a mistake, with the reason. The row stays, marked. */
export async function voidExpense(_previous: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData, ["void_reason"]);
  const context = await actionContext(["owner"], values);
  if (!context.ok) return context.state;
  const parsed = validateFormData(
    z.object({ id: uuid("Expense"), void_reason: requiredText("Reason", 500) }),
    formData,
  );
  if (!parsed.ok) return formFailure(undefined, values, parsed.fieldErrors);
  const { data, error } = await context.supabase
    .from("expenses")
    .update({ void_reason: parsed.data.void_reason })
    .eq("id", parsed.data.id)
    .eq("hostel_id", context.hostel.id)
    .select("id");
  if (error) return ruleFailure("voidExpense", error, RULES, values);
  if (!data.length) return formFailure("That expense could not be found. Refresh the page.");
  revalidatePath("/expenses");
  return formSuccess("Expense voided.");
}

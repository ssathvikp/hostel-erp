"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { actionContext, ruleFailure } from "@/lib/actions";
import { unexpectedFailure } from "@/lib/request-context";
import {
  formFailure,
  formSuccess,
  formValues,
  isoDate,
  uuid,
  validate,
  validateFormData,
  type FieldErrors,
  type FormState,
} from "@/lib/validation";

import { MEAL_LABELS, MEALS, NIGHT_STATUSES, WEEKDAYS, type MenuItem } from "./options";

const RULES: Record<string, string> = {
  meal_future: "That meal has not been served yet.",
  night_future: "That night has not come yet.",
};

const MAX_ITEMS = 300;

/** Saves the whole week. An empty box means that meal is not served. */
export async function saveMenu(_previous: FormState, formData: FormData): Promise<FormState> {
  const names = WEEKDAYS.flatMap(({ value }) => MEALS.map((meal) => `${value}-${meal}`));
  const values = formValues(formData, names);
  const context = await actionContext(["owner", "staff"], values);
  if (!context.ok) return context.state;

  const items: MenuItem[] = [];
  const errors: FieldErrors = {};
  for (const { value: weekday } of WEEKDAYS) {
    for (const meal of MEALS) {
      const text = values[`${weekday}-${meal}`]?.trim();
      if (!text) continue;
      if (text.length > MAX_ITEMS) {
        errors[`${weekday}-${meal}`] = [`Keep it under ${MAX_ITEMS} characters`];
      }
      items.push({ weekday, meal, items: text });
    }
  }
  if (Object.keys(errors).length > 0) return formFailure(undefined, values, errors);

  const { error } = await context.supabase.rpc("save_meal_menu", {
    p_hostel_id: context.hostel.id,
    p_items: items.map((item) => ({ ...item })),
  });
  if (error) return unexpectedFailure("saveMenu", error, values);
  revalidatePath("/mess");
  return formSuccess("Menu saved. Residents see it on their own page.");
}

const mealSchema = z.object({
  day: isoDate("Day"),
  meal: z.enum(MEALS, { error: "Choose a meal" }),
});

export async function markMeal(_previous: FormState, formData: FormData): Promise<FormState> {
  const context = await actionContext(["owner", "staff"]);
  if (!context.ok) return context.state;
  const parsed = validate(mealSchema, { day: formData.get("day"), meal: formData.get("meal") });
  const ate = z.array(uuid("Resident")).safeParse(formData.getAll("ate"));
  if (!parsed.ok || !ate.success) return formFailure("Refresh the page and try again.");
  const { data, error } = await context.supabase.rpc("mark_meal", {
    p_hostel_id: context.hostel.id,
    p_day: parsed.data.day,
    p_meal: parsed.data.meal,
    p_ate: ate.data,
  });
  if (error) return ruleFailure("markMeal", error, RULES);
  revalidatePath("/mess");
  return formSuccess(`${MEAL_LABELS[parsed.data.meal]} saved: ${data} ate.`);
}

/** Saves the roll call: one `mark-<resident id>` field per person. */
export async function markNight(_previous: FormState, formData: FormData): Promise<FormState> {
  const context = await actionContext(["owner", "staff"]);
  if (!context.ok) return context.state;
  const night = validateFormData(z.object({ night: isoDate("Night") }), formData);
  const marks = z
    .record(uuid("Resident"), z.enum(NIGHT_STATUSES))
    .safeParse(
      Object.fromEntries(
        [...formData]
          .filter(([name]) => name.startsWith("mark-"))
          .map(([name, value]) => [name.slice("mark-".length), value]),
      ),
    );
  if (!night.ok || !marks.success) return formFailure("Refresh the page and try again.");
  const { data, error } = await context.supabase.rpc("mark_night", {
    p_hostel_id: context.hostel.id,
    p_night: night.data.night,
    p_marks: marks.data,
  });
  if (error) return ruleFailure("markNight", error, RULES);
  revalidatePath("/attendance");
  return formSuccess(`Roll call saved for ${data} ${data === 1 ? "resident" : "residents"}.`);
}

"use client";

import { useActionState } from "react";

import { Alert, Badge, Button, Textarea } from "@/components/ui";
import { initialFormState } from "@/lib/validation/result";

import { markMeal, markNight, saveMenu } from "../actions";
import {
  MEAL_LABELS,
  MEALS,
  NIGHT_STATUS_LABELS,
  NIGHT_STATUSES,
  WEEKDAYS,
  type Meal,
  type MenuItem,
  type NightStatus,
} from "../options";
import type { MealStatus, SheetRow } from "../queries";

/** On phones a long sheet's save button stays above the tab bar while it scrolls. */
const stickySave =
  "max-md:sticky max-md:bottom-[calc(4rem+env(safe-area-inset-bottom))] max-md:w-full max-md:shadow-lg";

/** The whole week's food, one box per meal. */
export function MenuForm({ menu }: { menu: readonly MenuItem[] }) {
  const [state, action, pending] = useActionState(saveMenu, initialFormState);
  const saved = new Map(menu.map((item) => [`${item.weekday}-${item.meal}`, item.items]));
  const typed = state.status === "error" ? state.values : undefined;
  return (
    <form key={state.id} action={action} noValidate className="space-y-5">
      {state.formError && <Alert tone="error">{state.formError}</Alert>}
      {state.status === "success" && <Alert tone="success">{state.message}</Alert>}
      {WEEKDAYS.map((weekday) => (
        <fieldset key={weekday.value} className="border-t border-slate-200 pt-4">
          <legend className="pr-3 text-sm font-semibold text-slate-900">{weekday.label}</legend>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {MEALS.map((meal) => {
              const name = `${weekday.value}-${meal}`;
              return (
                <Textarea
                  key={name}
                  id={`menu-${name}`}
                  name={name}
                  label={MEAL_LABELS[meal]}
                  rows={2}
                  maxLength={300}
                  defaultValue={typed?.[name] ?? saved.get(name) ?? ""}
                  error={state.fieldErrors[name]?.[0]}
                />
              );
            })}
          </div>
        </fieldset>
      ))}
      <Button type="submit" loading={pending}>
        Save menu
      </Button>
    </form>
  );
}

/** Tick who ate. Until it is saved, everyone who did not say they would skip is ticked. */
export function MealSheetForm({
  day,
  meal,
  rows,
}: {
  day: string;
  meal: Meal;
  rows: readonly SheetRow<MealStatus>[];
}) {
  const [state, action, pending] = useActionState(markMeal, initialFormState);
  return (
    <form key={state.id} action={action} className="space-y-4">
      {state.formError && <Alert tone="error">{state.formError}</Alert>}
      {state.status === "success" && <Alert tone="success">{state.message}</Alert>}
      <input type="hidden" name="day" value={day} />
      <input type="hidden" name="meal" value={meal} />
      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-slate-900">Who ate</legend>
        <ul className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((row) => (
            <li key={row.residentId}>
              <label className="flex items-center gap-3 min-h-11 rounded-md px-2 py-2 text-sm hover:bg-slate-50">
                <input
                  type="checkbox"
                  name="ate"
                  value={row.residentId}
                  defaultChecked={row.status === null || row.status === "ate"}
                  className="size-5 shrink-0 accent-brand-600 md:size-4"
                />
                <span className="min-w-0">
                  <span className="font-medium text-slate-900">{row.name}</span>{" "}
                  <span className="text-slate-500">room {row.room}</span>
                </span>
                {row.status === "skipping" && <Badge tone="warning">Skipping</Badge>}
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
      <Button type="submit" loading={pending} className={stickySave}>
        Save {MEAL_LABELS[meal].toLowerCase()}
      </Button>
    </form>
  );
}

/** The night roll call. Everyone starts as present; change who is not. */
export function RollCallForm({
  night,
  rows,
}: {
  night: string;
  rows: readonly SheetRow<NightStatus>[];
}) {
  const [state, action, pending] = useActionState(markNight, initialFormState);
  return (
    <form key={state.id} action={action} className="space-y-4">
      {state.formError && <Alert tone="error">{state.formError}</Alert>}
      {state.status === "success" && <Alert tone="success">{state.message}</Alert>}
      <input type="hidden" name="night" value={night} />
      <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white px-4">
        {rows.map((row) => (
          <li key={row.residentId}>
            <fieldset className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3">
              <legend className="float-left text-sm">
                <span className="font-medium text-slate-900">{row.name}</span>{" "}
                <span className="text-slate-500">
                  room {row.room}, bed {row.bed}
                </span>
              </legend>
              <div className="grid w-full grid-cols-3 gap-2 md:flex md:w-auto md:gap-4">
                {NIGHT_STATUSES.map((status) => (
                  <label
                    key={status}
                    className="flex min-h-11 items-center justify-center gap-1.5 rounded-md border border-slate-200 text-sm text-slate-700 has-checked:border-brand-600 has-checked:bg-brand-50 md:min-h-0 md:border-0 md:has-checked:bg-transparent"
                  >
                    <input
                      type="radio"
                      name={`mark-${row.residentId}`}
                      value={status}
                      defaultChecked={(row.status ?? "present") === status}
                      className="size-4 accent-brand-600"
                    />
                    {NIGHT_STATUS_LABELS[status]}
                  </label>
                ))}
              </div>
            </fieldset>
          </li>
        ))}
      </ul>
      <Button type="submit" loading={pending} className={stickySave}>
        Save roll call
      </Button>
    </form>
  );
}

import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/shell/PageHeader";
import { DayPicker, EmptyState, focusRing } from "@/components/ui";
import { MealSheetForm, MenuForm } from "@/features/mess/components/MessForms";
import { MEAL_LABELS } from "@/features/mess/options";
import { getMealCounts, getMealSheet, getMenu } from "@/features/mess/queries";
import { cn } from "@/lib/cn";
import { addDays, dayParam } from "@/lib/days";
import { requireActiveHostel } from "@/lib/hostels/active";
import { createClient } from "@/lib/supabase/server";
import { todayIst } from "@/lib/validation";

export const metadata: Metadata = { title: "Food" };

/**
 * How many to cook for, who ate, and the weekly menu (EP-12). Counts run up
 * to tomorrow, so the kitchen can plan; only served meals can be marked.
 */
export default async function MessPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { hostel } = await requireActiveHostel();
  const params = await searchParams;
  const today = todayIst();
  const tomorrow = addDays(today, 1);
  const day = params.day === undefined ? today : dayParam(params.day, tomorrow);
  const supabase = await createClient();
  const [menu, counts] = await Promise.all([
    getMenu(supabase, hostel.id),
    getMealCounts(supabase, hostel.id, day),
  ]);
  const chosen = counts.find((count) => count.meal === params.meal);
  const sheet =
    chosen && day <= today ? await getMealSheet(supabase, hostel.id, day, chosen.meal) : null;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Food"
        description="How many to cook for, who ate, and the week's menu. Everyone with a bed is counted unless they say on their own page that they will skip."
      />

      <section aria-labelledby="counts-heading" className="space-y-4">
        <h2 id="counts-heading" className="text-base font-semibold text-slate-900">
          Head count
        </h2>
        <DayPicker path="/mess" day={day} max={tomorrow} />
        {counts.length === 0 ? (
          <EmptyState
            title="No meals on this day"
            description="Fill in the weekly menu below. A meal is served on the days it has a menu."
          />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {counts.map((count) => (
              <li
                key={count.meal}
                className={cn(
                  "space-y-1 rounded-lg border bg-white p-4 shadow-xs",
                  chosen?.meal === count.meal ? "border-brand-600" : "border-slate-200",
                )}
              >
                <h3 className="text-sm font-semibold text-slate-900">{MEAL_LABELS[count.meal]}</h3>
                <p className="text-2xl font-semibold text-slate-900 tabular-nums">
                  {count.expected}
                  <span className="text-sm font-normal text-slate-500"> to cook for</span>
                </p>
                <p className="text-xs text-slate-600">{count.items}</p>
                <p className="text-xs text-slate-500">
                  {count.skipping} skipping
                  {count.ate + count.missed > 0 && ` · ${count.ate} ate, ${count.missed} missed`}
                </p>
                {day <= today && (
                  <Link
                    href={`/mess?day=${day}&meal=${count.meal}`}
                    className={cn(
                      "inline-block rounded text-sm font-medium text-brand-700 hover:underline",
                      focusRing,
                    )}
                  >
                    Mark who ate<span className="sr-only"> {MEAL_LABELS[count.meal]}</span>
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
        {chosen && sheet && sheet.length > 0 && (
          <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
            <MealSheetForm
              key={`${day}:${chosen.meal}`}
              day={day}
              meal={chosen.meal}
              rows={sheet}
            />
          </div>
        )}
      </section>

      <section
        aria-labelledby="menu-heading"
        className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
      >
        <h2 id="menu-heading" className="text-base font-semibold text-slate-900">
          Weekly menu
        </h2>
        <p className="mt-1 mb-4 text-sm text-slate-600">
          Leave a box empty if you do not serve that meal.
        </p>
        <MenuForm menu={menu} />
      </section>
    </div>
  );
}

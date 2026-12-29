"use client";

import { useState } from "react";

import { focusRing } from "@/components/ui/styles";
import { MARKS, type Mark } from "@/features/occupancy/marks";
import { cn } from "@/lib/cn";

const RENT = 8500;

const FLOORS: { name: string; rooms: { number: string; beds: Mark[] }[] }[] = [
  {
    name: "Ground floor",
    rooms: [
      { number: "101", beds: ["taken", "taken", "taken"] },
      { number: "102", beds: ["taken", "owes", "taken"] },
      { number: "103", beds: ["taken", "free"] },
    ],
  },
  {
    name: "First floor",
    rooms: [
      { number: "201", beds: ["taken", "taken"] },
      { number: "202", beds: ["owes", "taken", "taken"] },
      { number: "203", beds: ["free", "taken", "closed"] },
    ],
  },
  {
    name: "Second floor",
    rooms: [
      { number: "301", beds: ["taken", "taken", "owes"] },
      { number: "302", beds: ["taken", "free"] },
      { number: "303", beds: ["taken", "taken"] },
    ],
  },
];

const START: Record<string, Mark> = Object.fromEntries(
  FLOORS.flatMap((floor) =>
    floor.rooms.flatMap(({ number, beds }) =>
      beds.map((mark, i) => [`${number}-${"ABC"[i]}`, mark] as const),
    ),
  ),
);

const SAID: Record<Mark, string> = {
  taken: "taken, rent paid",
  owes: "taken, rent overdue",
  free: "free",
  closed: "out of service",
};
/** What a tap does to a bed, and what the app says about it. */
const NEXT: Record<Mark, { mark: Mark; said: string }> = {
  free: { mark: "taken", said: "Someone moved in." },
  owes: { mark: "taken", said: `₹${RENT.toLocaleString("en-IN")} received. Receipt made.` },
  taken: { mark: "free", said: "They moved out. The bed is free." },
  closed: { mark: "free", said: "Repaired. The bed can be let again." },
};

/** A small hostel to try: the bed board from the app, with nothing to break. */
export function DemoBoard() {
  const [beds, setBeds] = useState(START);
  const [said, setSaid] = useState("");
  const count = (mark: Mark) => Object.values(beds).filter((bed) => bed === mark).length;
  const figures = [
    {
      label: "Beds taken",
      value: `${count("taken") + count("owes")} of ${Object.keys(beds).length}`,
    },
    { label: "Free", value: String(count("free")) },
    { label: "Rent overdue", value: `₹${(count("owes") * RENT).toLocaleString("en-IN")}` },
  ];

  return (
    <section aria-label="Try the bed board" className="panel overflow-hidden text-slate-900">
      <dl className="grid grid-cols-3 divide-x divide-slate-100 border-b border-slate-100">
        {figures.map(({ label, value }) => (
          <div key={label} className="p-3 sm:p-4">
            <dt className="text-xs text-slate-600 sm:text-sm">{label}</dt>
            <dd className="text-lg font-semibold tabular-nums sm:text-2xl">{value}</dd>
          </div>
        ))}
      </dl>
      <ul className="divide-y divide-slate-100 px-3 sm:px-4">
        {FLOORS.map((floor) => (
          <li key={floor.name} className="py-3">
            <p className="mb-2 text-xs text-slate-600">{floor.name}</p>
            <ul className="flex flex-wrap gap-x-2 gap-y-3 sm:gap-x-4">
              {floor.rooms.map((room) => (
                <li key={room.number} className="rounded-md bg-slate-50 px-1.5 pt-1.5 pb-1">
                  <div className="flex gap-1">
                    {room.beds.map((_, i) => {
                      const id = `${room.number}-${"ABC"[i]}`;
                      const mark = beds[id];
                      return (
                        <button
                          key={id}
                          type="button"
                          aria-label={`Bed ${id}, ${SAID[mark]}`}
                          onClick={() => {
                            setBeds({ ...beds, [id]: NEXT[mark].mark });
                            setSaid(`Bed ${id}: ${NEXT[mark].said}`);
                          }}
                          className={cn(
                            "h-11 w-7 rounded-[3px] transition-colors sm:w-8",
                            MARKS[mark],
                            focusRing,
                          )}
                        />
                      );
                    })}
                  </div>
                  <p className="mt-1 text-center text-xs font-medium text-slate-700">
                    {room.number}
                  </p>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
      <p
        role="status"
        className="min-h-11 border-t border-slate-100 px-3 py-3 text-sm text-slate-700 sm:px-4"
      >
        {said || "Try it: tap a yellow bed to take its rent, or a white one to fill it."}
      </p>
    </section>
  );
}

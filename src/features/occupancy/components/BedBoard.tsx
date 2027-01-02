import Link from "next/link";

import { focusRing } from "@/components/ui";
import { floorLabel } from "@/features/rooms/options";
import { cn } from "@/lib/cn";

import { MARKS, markOf, type Mark } from "../marks";
import type { OccupancyRoom, OccupancySnapshot } from "../queries";

/** `always` is off for the two that are only explained when a bed has them. */
const LEGEND: readonly { mark: Mark; label: string; always: boolean }[] = [
  { mark: "owes", label: "Pending", always: true },
  { mark: "paid", label: "Paid", always: true },
  { mark: "unbilled", label: "No bill yet", always: false },
  { mark: "free", label: "Empty", always: true },
  { mark: "closed", label: "Out of service", always: false },
];

/** "Room 101: 2 of 3 beds taken, 1 pending, 1 paid, 1 empty". */
function describe(room: OccupancyRoom, marks: readonly Mark[]): string {
  const count = (mark: Mark) => marks.filter((m) => m === mark).length;
  const parts = [
    `${count("unbilled") + count("paid") + count("owes")} of ${marks.length} beds taken`,
    count("owes") > 0 && `${count("owes")} pending`,
    count("paid") > 0 && `${count("paid")} paid`,
    count("unbilled") > 0 && `${count("unbilled")} with no bill yet`,
    count("free") > 0 && `${count("free")} empty`,
    count("closed") > 0 && `${count("closed")} out of service`,
  ];
  return `Room ${room.number}: ${parts.filter(Boolean).join(", ")}`;
}

function Slot({ mark }: { mark: Mark }) {
  return <span aria-hidden="true" className={cn("h-5 w-3 rounded-[2px]", MARKS[mark])} />;
}

/**
 * Every bed in the hostel at a glance, like the key rack behind a hostel
 * desk: a row for each floor, a tag for each room, a slot for each bed.
 */
export function BedBoard({
  snapshot,
  owed,
  unbilled,
}: {
  snapshot: OccupancySnapshot;
  /** What each resident who has been billed still owes, in paise. */
  owed: ReadonlyMap<string, number>;
  /** Who still needs a bill for this month. */
  unbilled: ReadonlySet<string>;
}) {
  const used = new Set(
    snapshot.floors.flatMap((floor) =>
      floor.roomList.flatMap((room) => room.beds.map((bed) => markOf(bed, owed, unbilled))),
    ),
  );
  return (
    <div>
      <ul className="divide-y divide-slate-100">
        {snapshot.floors.map((floor) => (
          <li key={floor.floor} className="py-3 first:pt-0 sm:flex sm:gap-4">
            <p className="mb-2 shrink-0 text-sm text-slate-600 sm:mb-0 sm:w-28 sm:pt-1">
              {floorLabel(floor.floor)}
            </p>
            <ul className="flex flex-wrap gap-1.5">
              {floor.roomList.map((room) => {
                const marks = room.beds.map((bed) => markOf(bed, owed, unbilled));
                return (
                  <li key={room.id}>
                    <Link
                      href={`/rooms/${room.id}`}
                      prefetch={false}
                      aria-label={describe(room, marks)}
                      className={cn(
                        "flex min-h-11 min-w-14 flex-col items-center justify-center gap-1 rounded-md bg-slate-50 px-2 py-1.5 hover:bg-brand-50",
                        focusRing,
                      )}
                    >
                      <span className="text-xs font-medium text-slate-700">{room.number}</span>
                      <span className="flex gap-0.5">
                        {marks.map((mark, i) => (
                          <Slot key={room.beds[i].id} mark={mark} />
                        ))}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ul>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 border-t border-slate-100 pt-3 text-xs text-slate-600">
        {LEGEND.filter(({ mark, always }) => always || used.has(mark)).map(({ mark, label }) => (
          <li key={mark} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={cn("h-3.5 w-2 rounded-[2px]", MARKS[mark])} />
            {label}
          </li>
        ))}
      </ul>
    </div>
  );
}

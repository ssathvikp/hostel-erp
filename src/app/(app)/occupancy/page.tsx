import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/shell/PageHeader";
import { buttonClass, EmptyState, Figures } from "@/components/ui";
import { AllocateBedButton, AllocateBoard } from "@/features/allocations/components/AllocateBoard";
import { getUnallocatedResidents } from "@/features/allocations/queries";
import { LeavingList } from "@/features/leaving/components/OfficeLeaving";
import { getLeaving } from "@/features/leaving/queries";
import {
  getOccupancySnapshot,
  occupancyPercent,
  type OccupancyBed,
  type OccupancyTotals,
} from "@/features/occupancy/queries";
import { BED_STATUS_LABELS, floorLabel, SHARING_TYPE_LABELS } from "@/features/rooms/options";
import { cn } from "@/lib/cn";
import { requireActiveHostel } from "@/lib/hostels/active";
import { createClient } from "@/lib/supabase/server";
import type { BedStatus } from "@/types";

export const metadata: Metadata = { title: "Occupancy" };

/** Each state has its own fill and border style, and is always labelled in text too. */
const BED_STYLES: Record<BedStatus, string> = {
  occupied: "border-brand-100 bg-brand-50",
  available: "border-slate-300 bg-white",
  blocked: "border-dashed border-slate-400 bg-slate-100",
  maintenance: "border-dashed border-slate-400 bg-slate-100",
};
const BED_TEXT: Record<BedStatus, string> = {
  occupied: "text-slate-600",
  available: "font-medium text-slate-900",
  blocked: "font-medium text-slate-900",
  maintenance: "font-medium text-slate-900",
};

function Summary({ totals }: { totals: OccupancyTotals }) {
  return (
    <Figures
      items={[
        { label: "Occupancy", value: `${occupancyPercent(totals)}%` },
        { label: "Total beds", value: String(totals.totalBeds) },
        { label: "Occupied", value: String(totals.occupiedBeds) },
        { label: "Vacant", value: String(totals.vacantBeds) },
        { label: "Out of service", value: String(totals.outOfServiceBeds) },
      ]}
    />
  );
}

function Bed({ bed }: { bed: OccupancyBed }) {
  return (
    // The link or button covers the whole bed, so a thumb can land anywhere on it.
    <li
      className={cn(
        "relative rounded-md border px-3 py-2 text-sm [&_:is(a,button)]:after:absolute [&_:is(a,button)]:after:inset-0",
        BED_STYLES[bed.status],
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium text-slate-900">{bed.label}</span>
        <span className={cn("text-xs", BED_TEXT[bed.status])}>{BED_STATUS_LABELS[bed.status]}</span>
      </div>
      <div className="mt-1 min-h-5 text-[0.8125rem] leading-5 break-words text-slate-600">
        {bed.occupant ? (
          <Link
            href={`/residents/${bed.occupant.id}`}
            className="font-medium text-brand-700 hover:underline"
          >
            {bed.occupant.name}
          </Link>
        ) : bed.status === "available" ? (
          <AllocateBedButton bed={{ id: bed.id, label: bed.label }} />
        ) : (
          (bed.reason ?? "Not available")
        )}
      </div>
    </li>
  );
}

/**
 * Who sleeps where, floor by floor (E6-T6). Figures are derived from live
 * allocations (E6-T5); allocating from a vacant bed refreshes the page data
 * through the server action, without a full reload.
 */
export default async function OccupancyPage() {
  const { hostel } = await requireActiveHostel();
  const supabase = await createClient();
  const [snapshot, residents, leaving] = await Promise.all([
    getOccupancySnapshot(supabase, hostel.id),
    getUnallocatedResidents(supabase, hostel.id),
    getLeaving(supabase, hostel.id),
  ]);
  const beds = Object.fromEntries(
    snapshot.floors
      .flatMap((floor) => floor.roomList.flatMap((room) => room.beds))
      .flatMap((bed) => (bed.occupant ? [[bed.occupant.id, bed.label]] : [])),
  );

  return (
    <div className="space-y-8">
      <PageHeader title="Occupancy" description="Who is in each bed today." />

      {snapshot.hostel.totalBeds === 0 ? (
        <EmptyState
          title="No beds yet"
          description="Add rooms to see which beds are free."
          action={
            <Link href="/rooms" className={buttonClass()}>
              Go to rooms
            </Link>
          }
        />
      ) : (
        <AllocateBoard residentOptions={residents.map((r) => ({ value: r.id, label: r.label }))}>
          <Summary totals={snapshot.hostel} />

          {leaving.length > 0 && (
            <section aria-labelledby="leaving" className="mt-8 space-y-3">
              <h2 id="leaving" className="scroll-mt-20 text-lg font-semibold text-slate-900">
                Beds opening soon
              </h2>
              <LeavingList notices={leaving} beds={beds} />
            </section>
          )}

          {snapshot.floors.map((floor) => (
            <section
              key={floor.floor}
              aria-labelledby={`floor-${floor.floor}`}
              className="mt-8 space-y-3"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 id={`floor-${floor.floor}`} className="text-lg font-semibold text-slate-900">
                  {floorLabel(floor.floor)}
                </h2>
                <p className="text-sm text-slate-600 tabular-nums">
                  {floor.occupiedBeds} of {floor.totalBeds} occupied (
                  <span className="font-medium text-slate-900">{occupancyPercent(floor)}%</span>),{" "}
                  {floor.vacantBeds} vacant
                  {floor.outOfServiceBeds > 0 && `, ${floor.outOfServiceBeds} out of service`}
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {floor.roomList.map((room) => (
                  <article key={room.id} aria-labelledby={`room-${room.id}`} className="panel p-4">
                    <h3
                      id={`room-${room.id}`}
                      className="-mt-2 mb-1 flex items-center gap-2 text-sm md:-mt-1"
                    >
                      <Link
                        href={`/rooms/${room.id}`}
                        className="inline-flex min-h-11 items-center rounded font-semibold text-brand-700 hover:underline md:min-h-8"
                      >
                        Room {room.number}
                      </Link>
                      <span className="text-slate-500">
                        {SHARING_TYPE_LABELS[room.sharingType]}
                      </span>
                    </h3>
                    <ul className="grid grid-cols-2 gap-2">
                      {room.beds.map((bed) => (
                        <Bed key={bed.id} bed={bed} />
                      ))}
                    </ul>
                  </article>
                ))}
              </div>
            </section>
          ))}
        </AllocateBoard>
      )}
    </div>
  );
}

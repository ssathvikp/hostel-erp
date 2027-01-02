import Link from "next/link";

import { Badge, Table, TBody, Td, Th, THead, Tr } from "@/components/ui";

import { ALLOCATION_EVENT_LABELS, ALLOCATION_EVENT_TONES } from "../options";
import type { AllocationEvent } from "../queries";

// Calendar dates are stored as YYYY-MM-DD; format them without shifting days.
const day = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });
const moment = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

/**
 * The immutable allocation log (E6-T7): who moved where, when, and who
 * recorded it. Shown on the room page.
 */
export function AllocationHistory({
  events,
  caption,
}: {
  events: AllocationEvent[];
  caption: string;
}) {
  if (events.length === 0) {
    return <p className="text-sm text-slate-600">Nothing recorded yet.</p>;
  }
  return (
    <Table caption={caption}>
      <THead>
        <tr>
          <Th>What</Th>
          <Th>Resident</Th>
          <Th>Effective</Th>
          <Th>Recorded</Th>
        </tr>
      </THead>
      <TBody>
        {events.map((event) => (
          <Tr key={event.id}>
            <Td phone="title">
              <Badge tone={ALLOCATION_EVENT_TONES[event.action]}>
                {ALLOCATION_EVENT_LABELS[event.action]}
              </Badge>
            </Td>
            <Td label="Resident">
              <Link
                href={`/residents/${event.residentId}`}
                className="font-medium text-brand-700 hover:underline"
              >
                {event.residentName}
              </Link>
              <span className="text-slate-500"> · {event.bedLabel}</span>
            </Td>
            <Td label="Effective">{day.format(new Date(event.effectiveDate))}</Td>
            <Td label="Recorded" className="text-slate-600">
              {moment.format(new Date(event.recordedAt))}
              {event.actorName && <span> by {event.actorName}</span>}
            </Td>
          </Tr>
        ))}
      </TBody>
    </Table>
  );
}

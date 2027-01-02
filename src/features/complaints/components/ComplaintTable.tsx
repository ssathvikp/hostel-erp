import Link from "next/link";

import { Badge, Table, TBody, Td, Th, THead, Tr } from "@/components/ui";

import {
  COMPLAINT_STATUS_LABELS,
  COMPLAINT_STATUS_TONES,
  PRIORITY_LABELS,
  PRIORITY_TONES,
} from "../options";
import type { ComplaintRow } from "../queries";

export function ComplaintStatusBadge({ status }: { status: ComplaintRow["status"] }) {
  return <Badge tone={COMPLAINT_STATUS_TONES[status]}>{COMPLAINT_STATUS_LABELS[status]}</Badge>;
}

export function PriorityBadge({ priority }: { priority: ComplaintRow["priority"] }) {
  return <Badge tone={PRIORITY_TONES[priority]}>{PRIORITY_LABELS[priority]}</Badge>;
}

/** Open complaints in a table, for the room and resident pages (E15-T2). */
export function ComplaintTable({
  rows,
  caption,
}: {
  rows: readonly ComplaintRow[];
  caption: string;
}) {
  return (
    <Table caption={caption}>
      <THead>
        <tr>
          <Th>#</Th>
          <Th>Complaint</Th>
          <Th>Priority</Th>
          <Th>Status</Th>
          <Th>Worker</Th>
        </tr>
      </THead>
      <TBody>
        {rows.map((row) => (
          <Tr key={row.id}>
            <Td label="Number" className="text-slate-500 tabular-nums">
              {row.number}
            </Td>
            <Td phone="title" className="whitespace-normal">
              <Link
                href={`/complaints/${row.id}`}
                className="font-medium text-brand-700 hover:underline"
              >
                {row.title}
              </Link>
              <span className="block text-xs text-slate-500">
                {row.categoryName}
                {row.kind === "scheduled" && " · Scheduled"}
                {row.residentName && ` · ${row.residentName}`}
              </span>
            </Td>
            <Td label="Priority">
              <PriorityBadge priority={row.priority} />
            </Td>
            <Td phone="badge">
              <ComplaintStatusBadge status={row.status} />
            </Td>
            <Td label="Worker">
              {row.workerName ?? <span className="text-slate-600">Nobody yet</span>}
            </Td>
          </Tr>
        ))}
      </TBody>
    </Table>
  );
}

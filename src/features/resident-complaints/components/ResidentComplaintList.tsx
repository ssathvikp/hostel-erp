import { Badge } from "@/components/ui";
import {
  COMPLAINT_STATUS_LABELS as STATUS_LABELS,
  COMPLAINT_STATUS_TONES as STATUS_TONES,
} from "@/features/complaints/options";

import type { ResidentComplaint } from "../queries";
import { RespondToFix } from "./ResidentForms";

const at = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

const STEP_LABELS: Record<string, string> = {
  created: "Reported",
  assigned: "Someone is assigned",
  in_progress: "Work started",
  on_hold: "On hold",
  resolved: "Marked fixed",
  closed: "Closed",
  reopened: "Reopened",
  confirmed: "You confirmed the fix",
};

/** A resident's own complaints and where each has got to (E15-T4). */
export function ResidentComplaintList({
  complaints,
  token,
  via,
}: {
  complaints: readonly ResidentComplaint[];
  token: string;
  /** Which kind of link the token is: the SMS status link or the resident's page. */
  via: "status" | "home";
}) {
  if (complaints.length === 0) {
    return <p className="text-sm text-slate-600">No complaints in the last 90 days.</p>;
  }
  return (
    <ul className="space-y-3">
      {complaints.map((complaint) => (
        <li
          key={complaint.id}
          className="space-y-3 rounded-lg border border-slate-200 bg-white p-4"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="font-semibold text-slate-900">
                #{complaint.number} · {complaint.category}
              </h2>
              {complaint.description && (
                <p className="text-sm break-words text-slate-600">{complaint.description}</p>
              )}
            </div>
            <Badge tone={STATUS_TONES[complaint.status]}>{STATUS_LABELS[complaint.status]}</Badge>
          </div>
          <ol className="space-y-1 border-l border-slate-200 pl-3 text-sm">
            {complaint.steps.map((step, index) => (
              <li key={index} className="text-slate-700">
                {STEP_LABELS[step.kind === "status" ? (step.to ?? "") : step.kind] ?? step.kind}
                {step.kind === "assigned" && complaint.worker && ` (${complaint.worker})`}
                <span className="block text-xs text-slate-500">{at.format(new Date(step.at))}</span>
              </li>
            ))}
          </ol>
          {complaint.status === "resolved" && (
            <div className="space-y-2 rounded-md bg-slate-50 p-3">
              <p className="text-sm font-medium text-slate-900">Is it fixed?</p>
              <RespondToFix token={token} complaintId={complaint.id} via={via} />
            </div>
          )}
          {complaint.rating && (
            <p className="text-xs text-slate-500">You rated the fix {complaint.rating}/5.</p>
          )}
        </li>
      ))}
    </ul>
  );
}

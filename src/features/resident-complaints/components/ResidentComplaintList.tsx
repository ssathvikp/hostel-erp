import { Badge } from "@/components/ui";
import {
  COMPLAINT_STATUS_LABELS as STATUS_LABELS,
  COMPLAINT_STATUS_TONES as STATUS_TONES,
  isConfirmed,
} from "@/features/complaints/options";

import {
  dateFormats,
  english,
  type DateFormats,
  type Translate,
} from "@/features/resident-home/i18n";

import type { ResidentComplaint } from "../queries";
import { RespondToFix } from "./ResidentForms";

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
  t = english,
  dates = dateFormats("en"),
}: {
  complaints: readonly ResidentComplaint[];
  token: string;
  /** Which kind of link the token is: the SMS status link or the resident's page. */
  via: "status" | "home";
  t?: Translate;
  dates?: DateFormats;
}) {
  if (complaints.length === 0) {
    return <p className="text-sm text-slate-600">{t("No complaints in the last 90 days.")}</p>;
  }
  return (
    <ul className="space-y-3">
      {complaints.map((complaint) => (
        <li key={complaint.id} className="space-y-3 panel p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="font-semibold text-slate-900">
                #{complaint.number} {complaint.category}
              </h2>
              {complaint.description && (
                <p className="text-sm break-words text-slate-600">{complaint.description}</p>
              )}
            </div>
            <Badge tone={STATUS_TONES[complaint.status]}>
              {t(STATUS_LABELS[complaint.status])}
            </Badge>
          </div>
          <ol className="space-y-1 border-l border-slate-200 pl-3 text-sm">
            {complaint.steps.map((step, index) => (
              <li key={index} className="text-slate-700">
                {t(STEP_LABELS[step.kind === "status" ? (step.to ?? "") : step.kind] ?? step.kind)}
                {step.kind === "assigned" && complaint.worker && ` (${complaint.worker})`}
                <span className="block text-xs text-slate-500">{dates.time(step.at)}</span>
              </li>
            ))}
          </ol>
          {complaint.status === "resolved" && (
            <div className="space-y-2 rounded-md bg-slate-50 p-3">
              <p className="text-sm font-medium text-slate-900">{t("Is it fixed?")}</p>
              <RespondToFix token={token} complaintId={complaint.id} via={via} />
            </div>
          )}
          {complaint.rating &&
            isConfirmed({
              status: complaint.status,
              resolvedAt: complaint.resolved_at,
              confirmedAt: complaint.confirmed_at,
            }) && (
              <p className="text-xs text-slate-500">
                {t("You rated the fix {rating}/5.", { rating: complaint.rating })}
              </p>
            )}
        </li>
      ))}
    </ul>
  );
}

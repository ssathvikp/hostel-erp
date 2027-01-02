import Link from "next/link";

import { focusRing } from "@/components/ui";
import type { UpiClaim } from "@/features/upi/queries";
import { cn } from "@/lib/cn";
import { formatPaise } from "@/lib/money";

import { ClaimDialogs } from "./ClaimDialogs";

const day = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });
const at = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

/** One UPI payment a resident says they made, with their screenshot. */
export function ClaimCard({ claim }: { claim: UpiClaim }) {
  return (
    <li className="flex gap-4 panel p-4">
      {claim.proofUrl ? (
        <a
          href={claim.proofUrl}
          target="_blank"
          rel="noreferrer"
          className={cn("h-fit shrink-0 rounded-md", focusRing)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- a private, short-lived link */}
          <img
            src={claim.proofUrl}
            alt={`Screenshot from ${claim.residentName}, opens larger`}
            className="h-44 w-24 rounded-md border border-slate-200 object-cover object-top sm:w-28"
          />
        </a>
      ) : (
        <p className="grid h-44 w-24 shrink-0 place-items-center rounded-md border border-dashed border-slate-300 p-2 text-center text-sm text-slate-600 sm:w-28">
          No screenshot
        </p>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1 text-sm text-slate-700">
        <h3 className="font-semibold break-words">
          <Link
            href={`/residents/${claim.residentId}`}
            className="tap text-brand-700 hover:underline"
          >
            {claim.residentName}
          </Link>
        </h3>
        <p className="text-xl font-semibold text-slate-900 tabular-nums">
          {formatPaise(claim.amount)}
        </p>
        <p>
          UPI, {day.format(new Date(claim.paidOn))}
          {claim.roomNumber && <span className="block">Room {claim.roomNumber}</span>}
        </p>
        {claim.proofReused && (
          <p className="font-medium text-red-700">This screenshot was sent before.</p>
        )}
        {claim.oldVpa && (
          <p className="font-medium break-words text-red-700">
            Paid to an old UPI ID, {claim.oldVpa}.
          </p>
        )}
        {claim.status === "waiting" ? (
          <div className="mt-auto pt-2">
            <ClaimDialogs claim={claim} />
          </div>
        ) : (
          <div className="text-slate-600">
            <p>
              {claim.status === "confirmed" ? "Received" : "Not received"}:{" "}
              {claim.decidedBy ?? "Hostel"}
              {claim.decidedAt && `, ${at.format(new Date(claim.decidedAt))}`}
            </p>
            {claim.receiptNumber && (
              <p>
                Receipt <span className="font-mono">{claim.receiptNumber}</span>
              </p>
            )}
            {claim.rejectReason && <p className="break-words">{claim.rejectReason}</p>}
          </div>
        )}
      </div>
    </li>
  );
}

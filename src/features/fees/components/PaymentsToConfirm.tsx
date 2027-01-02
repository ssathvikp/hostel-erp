import Link from "next/link";

import { ChequeActions } from "@/features/fees/components/ChequeDialogs";
import type { PendingCheque } from "@/features/fees/queries";
import { ClaimCard } from "@/features/upi/components/ClaimCard";
import type { UpiClaim } from "@/features/upi/queries";
import { formatPaise } from "@/lib/money";

/** More than this and the rest of the page is out of reach; the full lists have their own. */
const SHOWN = 4;

const day = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });

/** Money the hostel has been told about and has not checked: UPI payments and cheques. */
export function PaymentsToConfirm({
  claims,
  claimCount,
  cheques,
  isOwner,
}: {
  claims: readonly UpiClaim[];
  claimCount: number;
  cheques: readonly PendingCheque[];
  isOwner: boolean;
}) {
  const count = claimCount + cheques.length;
  return (
    <section aria-labelledby="confirm-heading" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 id="confirm-heading" className="text-lg font-semibold text-slate-900">
          Payments to confirm{count > 0 && ` (${count})`}
        </h2>
        <Link
          href="/fees/upi?show=confirmed"
          className="inline-flex min-h-11 items-center text-sm font-medium text-brand-700 md:min-h-0"
        >
          Earlier UPI payments
        </Link>
      </div>
      {count === 0 ? (
        <p className="panel p-4 font-medium text-slate-900">All confirmed</p>
      ) : (
        <>
          <p className="text-sm text-slate-600">
            Check that the money is in your bank first. A screenshot can be faked.
          </p>
          <ul className="grid gap-3 lg:grid-cols-2">
            {claims.slice(0, SHOWN).map((claim) => (
              <ClaimCard key={claim.id} claim={claim} />
            ))}
            {cheques.slice(0, SHOWN).map((cheque) => (
              <li key={cheque.id} className="flex flex-col gap-1 panel p-4 text-sm text-slate-700">
                <h3 className="font-semibold break-words">
                  <Link
                    href={`/residents/${cheque.residentId}`}
                    className="tap text-brand-700 hover:underline"
                  >
                    {cheque.residentName}
                  </Link>
                </h3>
                <p className="text-xl font-semibold text-slate-900 tabular-nums">
                  {formatPaise(cheque.amount)}
                </p>
                <p>
                  Cheque {cheque.chequeNumber}, {cheque.bank}
                  <span className="block">{day.format(new Date(cheque.receivedOn))}</span>
                </p>
                <div className="mt-auto pt-2 *:justify-start">
                  {isOwner ? (
                    <ChequeActions
                      id={cheque.id}
                      subject={`cheque ${cheque.chequeNumber} for ${formatPaise(cheque.amount)}`}
                      receivedOn={cheque.receivedOn}
                    />
                  ) : (
                    <p className="text-slate-600">The owner marks it cleared.</p>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {claimCount > SHOWN && (
            <p>
              <Link
                href="/fees/upi"
                className="inline-flex min-h-11 items-center text-sm font-medium text-brand-700"
              >
                See all {claimCount} UPI payments
              </Link>
            </p>
          )}
          {cheques.length > SHOWN && (
            <p>
              <Link
                href="/fees/cheques"
                className="inline-flex min-h-11 items-center text-sm font-medium text-brand-700"
              >
                See all {cheques.length} cheques
              </Link>
            </p>
          )}
        </>
      )}
    </section>
  );
}

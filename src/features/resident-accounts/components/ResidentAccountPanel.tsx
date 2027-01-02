import { getConsents } from "@/features/consent/queries";
import { siteUrl } from "@/lib/payments/config";
import { createClient } from "@/lib/supabase/server";

import { getResidentAccount } from "../queries";
import { usernameIsCurrent } from "../username";
import { AccountControls } from "./AccountControls";

const time = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});
const day = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });
const format = (value: string | null) => value && time.format(new Date(value));

/** The resident's username and password, on their profile. */
export async function ResidentAccountPanel({
  hostelId,
  residentId,
  residentName,
  phone,
  hostelName,
}: {
  hostelId: string;
  residentId: string;
  residentName: string;
  phone: string;
  hostelName: string;
}) {
  const [account, consents] = await Promise.all([
    getResidentAccount(residentId),
    getConsents(await createClient(), hostelId, residentId),
  ]);
  // Only while they have not agreed again since.
  const withdrawn = consents.every((consent) => consent.withdrawnAt)
    ? consents
        .map((consent) => consent.withdrawnAt!)
        .sort()
        .at(-1)
    : undefined;
  const outdated = Boolean(
    account?.room_number &&
    account.bed_label &&
    !usernameIsCurrent(account.username, residentName, account.room_number, account.bed_label),
  );

  return (
    <section aria-labelledby="account-heading" className="panel p-5 sm:p-6">
      <h2 id="account-heading" className="mb-4 text-base font-semibold text-slate-900">
        Username and password
      </h2>
      <div className="space-y-4">
        {account && (
          <dl className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)] gap-x-4 gap-y-3 text-sm sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)] sm:gap-x-6">
            <dt className="text-slate-500">Username</dt>
            <dd className="font-mono break-all text-slate-900">{account.username}</dd>
            <dt className="text-slate-500">Sign-in</dt>
            <dd className="text-slate-900">{account.is_on ? "On" : "Off"}</dd>
            <dt className="text-slate-500">Password</dt>
            <dd className="text-slate-900">
              {account.has_password
                ? `Set ${format(account.password_set_at)}`
                : account.setup_expires_at
                  ? "Not set yet. They have a set-up link."
                  : "Not set yet"}
            </dd>
            <dt className="text-slate-500">Last sign-in</dt>
            <dd className="text-slate-900">{format(account.last_sign_in_at) ?? "Never"}</dd>
            {account.setup_expires_at && (
              <>
                <dt className="text-slate-500">Link works until</dt>
                <dd className="text-slate-900">{format(account.setup_expires_at)}</dd>
              </>
            )}
          </dl>
        )}
        <AccountControls
          residentId={residentId}
          residentName={residentName}
          phone={phone}
          hostelName={hostelName}
          signInUrl={`${siteUrl()}/resident`}
          account={
            account && {
              username: account.username,
              isOn: account.is_on,
              hasPassword: account.has_password,
              outdated,
            }
          }
        />
        {withdrawn && (
          <p className="border-t border-slate-200 pt-4 text-sm text-slate-600">
            Withdrew their privacy consent on {day.format(new Date(withdrawn))}.
          </p>
        )}
      </div>
    </section>
  );
}

"use client";

import Link from "next/link";
import { useActionState } from "react";

import { Alert, Button } from "@/components/ui";
import { RESIDENT_NOTICE_VERSION } from "@/lib/legal";
import { initialFormState } from "@/lib/validation/result";

import { recordConsent } from "../actions";
import type { Consent } from "../queries";

const day = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });

function describe(consent: Consent): string {
  const how =
    consent.method === "resident_page"
      ? "on their own page"
      : `at the hostel${consent.recordedBy ? `, recorded by ${consent.recordedBy}` : ""}`;
  const withdrawn = consent.withdrawnAt
    ? ` Withdrawn ${day.format(new Date(consent.withdrawnAt))}.`
    : "";
  return `Agreed to the ${consent.version} notice on ${day.format(new Date(consent.givenAt))} ${how}.${withdrawn}`;
}

/** Whether a resident agreed to how their data is used (DPDP Act 2023). */
export function ConsentPanel({
  residentId,
  residentName,
  consents,
}: {
  residentId: string;
  residentName: string;
  consents: readonly Consent[];
}) {
  const [state, action, pending] = useActionState(recordConsent, initialFormState);
  const live = consents.filter((consent) => !consent.withdrawnAt);
  const current = live.some((consent) => consent.version === RESIDENT_NOTICE_VERSION);

  return (
    <div className="space-y-4 text-sm text-slate-700">
      {state.formError && <Alert tone="error">{state.formError}</Alert>}
      {consents.length === 0 ? (
        <p>{residentName} has not agreed to the privacy notice yet.</p>
      ) : (
        <ul className="space-y-1">
          {consents.map((consent) => (
            <li key={consent.id}>{describe(consent)}</li>
          ))}
        </ul>
      )}
      {!current && live.length > 0 && <p>The notice has changed since. Ask them again.</p>}
      {!current && (
        <p>
          Show them the{" "}
          <Link href="/legal/residents" target="_blank" className="text-brand-700 underline">
            privacy notice for residents
          </Link>
          , or let them agree on their own page.
        </p>
      )}
      <form action={action} className="flex flex-wrap gap-3">
        <input type="hidden" name="resident_id" value={residentId} />
        {!current && (
          <Button
            type="submit"
            size="sm"
            variant="secondary"
            name="given"
            value="true"
            loading={pending}
          >
            They read it and agree
          </Button>
        )}
        {live.length > 0 && (
          <Button
            type="submit"
            size="sm"
            variant="secondary"
            name="given"
            value="false"
            loading={pending}
          >
            They withdrew consent
          </Button>
        )}
      </form>
    </div>
  );
}

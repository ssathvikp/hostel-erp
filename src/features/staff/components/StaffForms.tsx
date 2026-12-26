"use client";

import { useActionState, useEffect, useState } from "react";

import {
  Alert,
  Button,
  buttonClass,
  CopyButton,
  Input,
  Modal,
  Select,
  Textarea,
} from "@/components/ui";
import { paiseToInput } from "@/lib/money";
import { initialFormState } from "@/lib/validation/result";
import { whatsappLink } from "@/lib/whatsapp";

import { cancelInvitation, inviteStaff, saveStaffRecord, setStaffAccess } from "../actions";
import { STAFF_JOB_OPTIONS } from "../options";
import type { StaffAccount, StaffRecord } from "../queries";

/** Invites someone to sign in; the link is shown once, to copy or send. */
export function InviteStaffForm({ hostelName }: { hostelName: string }) {
  const [state, action, pending] = useActionState(inviteStaff, initialFormState);
  const link = state.status === "success" ? state.message : undefined;
  return (
    <div className="space-y-4">
      {link && (
        <div
          role="status"
          className="space-y-3 rounded-md border border-emerald-200 bg-emerald-50 p-4"
        >
          <p className="text-sm text-emerald-900">
            Invitation ready. Send them this link now: it is not shown again. It works once, for 7
            days, and whoever has it can join, so send it only to them.
          </p>
          <p className="font-mono text-xs break-all text-emerald-900">{link}</p>
          <div className="flex flex-wrap gap-2">
            <CopyButton text={link} />
            <a
              href={whatsappLink(`Join ${hostelName} on Hostel ERP: ${link}`)}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClass({ variant: "secondary", size: "sm" })}
            >
              Send on WhatsApp
            </a>
          </div>
        </div>
      )}
      <form key={state.id} action={action} noValidate className="space-y-4">
        {state.formError && <Alert tone="error">{state.formError}</Alert>}
        <div className="grid gap-4 sm:grid-cols-3">
          <Input
            id="invite-name"
            name="full_name"
            label="Name"
            required
            maxLength={120}
            defaultValue={state.values?.full_name ?? ""}
            error={state.fieldErrors.full_name?.[0]}
          />
          <Input
            id="invite-email"
            name="email"
            type="email"
            label="Email"
            required
            defaultValue={state.values?.email ?? ""}
            hint="They sign in with it."
            error={state.fieldErrors.email?.[0]}
          />
          <Input
            id="invite-phone"
            name="phone"
            label="Mobile"
            inputMode="tel"
            defaultValue={state.values?.phone ?? ""}
            hint="Optional."
            error={state.fieldErrors.phone?.[0]}
          />
        </div>
        <Button type="submit" loading={pending}>
          Make invitation
        </Button>
      </form>
    </div>
  );
}

export function CancelInvitationButton({ id, name }: { id: string; name: string }) {
  const [state, action, pending] = useActionState(cancelInvitation, initialFormState);
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <Button
        type="submit"
        size="sm"
        variant="secondary"
        loading={pending}
        aria-label={`Cancel the invitation for ${name}`}
      >
        Cancel
      </Button>
      {state.formError && <p className="mt-1 text-xs text-red-700">{state.formError}</p>}
    </form>
  );
}

/** Turn a sign-in off or on, or move it to another hostel. */
export function StaffAccessControls({
  account,
  otherHostels,
}: {
  account: StaffAccount;
  otherHostels: readonly { id: string; name: string }[];
}) {
  const [state, action, pending] = useActionState(setStaffAccess, initialFormState);
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <form action={action}>
        <input type="hidden" name="profile_id" value={account.id} />
        <input type="hidden" name="active" value={String(!account.active)} />
        <Button
          type="submit"
          size="sm"
          variant="secondary"
          loading={pending}
          aria-label={`Turn ${account.active ? "off" : "on"} access for ${account.name}`}
        >
          {account.active ? "Turn off" : "Turn on"}
        </Button>
      </form>
      {account.active && otherHostels.length > 0 && (
        <form action={action} className="flex items-center gap-2">
          <input type="hidden" name="profile_id" value={account.id} />
          <input type="hidden" name="active" value="true" />
          <select
            name="hostel_id"
            aria-label={`Hostel to move ${account.name} to`}
            className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm"
          >
            {otherHostels.map((hostel) => (
              <option key={hostel.id} value={hostel.id}>
                {hostel.name}
              </option>
            ))}
          </select>
          <Button type="submit" size="sm" variant="secondary" aria-label={`Move ${account.name}`}>
            Move
          </Button>
        </form>
      )}
      {state.formError && <p className="text-xs text-red-700">{state.formError}</p>}
    </div>
  );
}

export function StaffRecordDialog({ record, today }: { record?: StaffRecord; today: string }) {
  const [state, action, pending] = useActionState(saveStaffRecord, initialFormState);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (state.status === "success") setOpen(false);
  }, [state]);
  const formId = `staff-record-${record?.id ?? "new"}`;
  const typed = state.status === "error" ? state.values : undefined;
  return (
    <>
      <Button
        size={record ? "sm" : "md"}
        variant={record ? "secondary" : "primary"}
        onClick={() => setOpen(true)}
        aria-label={record ? `Edit ${record.fullName}` : undefined}
      >
        {record ? "Edit" : "Add staff record"}
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={record ? `Edit ${record.fullName}` : "Add a staff record"}
        description="Only you can see these records."
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form={formId} loading={pending}>
              Save
            </Button>
          </>
        }
      >
        <form key={state.id} id={formId} action={action} noValidate className="space-y-4">
          {state.formError && <Alert tone="error">{state.formError}</Alert>}
          {record && <input type="hidden" name="record_id" value={record.id} />}
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              id={`${formId}-name`}
              name="full_name"
              label="Name"
              required
              maxLength={120}
              defaultValue={typed?.full_name ?? record?.fullName ?? ""}
              error={state.fieldErrors.full_name?.[0]}
            />
            <Select
              id={`${formId}-job`}
              name="job"
              label="Job"
              required
              options={STAFF_JOB_OPTIONS}
              defaultValue={typed?.job ?? record?.job ?? "warden"}
              error={state.fieldErrors.job?.[0]}
            />
            <Input
              id={`${formId}-phone`}
              name="phone"
              label="Mobile"
              inputMode="tel"
              hint="Optional."
              defaultValue={typed?.phone ?? record?.phone ?? ""}
              error={state.fieldErrors.phone?.[0]}
            />
            <Input
              id={`${formId}-salary`}
              name="monthly_salary"
              label="Monthly salary (₹)"
              inputMode="decimal"
              hint="Optional."
              defaultValue={
                typed?.monthly_salary ??
                (record?.monthlySalary ? paiseToInput(record.monthlySalary) : "")
              }
              error={state.fieldErrors.monthly_salary?.[0]}
            />
            <Input
              id={`${formId}-joined`}
              name="joined_on"
              type="date"
              label="Joined"
              required
              defaultValue={typed?.joined_on ?? record?.joinedOn ?? today}
              error={state.fieldErrors.joined_on?.[0]}
            />
            <Input
              id={`${formId}-left`}
              name="left_on"
              type="date"
              label="Left"
              hint="Only once they have left."
              defaultValue={typed?.left_on ?? record?.leftOn ?? ""}
              error={state.fieldErrors.left_on?.[0]}
            />
          </div>
          <Textarea
            id={`${formId}-notes`}
            name="notes"
            label="Notes"
            rows={2}
            maxLength={500}
            hint="Optional."
            defaultValue={typed?.notes ?? record?.notes ?? ""}
            error={state.fieldErrors.notes?.[0]}
          />
        </form>
      </Modal>
    </>
  );
}

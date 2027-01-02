"use client";

import { useActionState, useEffect, useState } from "react";

import {
  Alert,
  Button,
  buttonClass,
  Checkbox,
  Input,
  Modal,
  Select,
  Textarea,
} from "@/components/ui";
import { paiseToInput } from "@/lib/money";
import { todayIst } from "@/lib/validation";
import { shrinkInputFiles } from "@/lib/images/shrink";
import { COMPLAINT_VIDEO_MAX_BYTES } from "@/lib/complaints/file-type";
import { FORM_FILE_MAX_BYTES } from "@/lib/uploads";
import { formFailure, initialFormState, type FormState } from "@/lib/validation/result";
import { whatsappLink } from "@/lib/whatsapp";
import type { ComplaintPriority } from "@/types";

import {
  assignComplaint,
  commentOnComplaint,
  createJobLink,
  finishComplaintUpload,
  recordVendorPayout,
  routeComplaint,
  saveComplaintCosts,
  startComplaintUpload,
  updateComplaint,
  uploadComplaintFile,
} from "../actions";
import { PAYOUT_MODE_OPTIONS, PRIORITY_OPTIONS } from "../options";

/** A form inside a modal opened by a button; closes itself once saved. */
function useDialog(state: FormState) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (state.status === "success") setOpen(false);
  }, [state]);
  return { open, setOpen };
}

function Announce({ state }: { state: FormState }) {
  if (state.status === "success" && state.message) {
    return (
      <p role="status" className="text-sm text-slate-900">
        {state.message}
      </p>
    );
  }
  if (state.status === "error" && state.formError) {
    return <Alert tone="error">{state.formError}</Alert>;
  }
  return null;
}

/** Choose or change the worker, or let routing find one (E15-T7). */
export function AssignForm({
  id,
  workerId,
  workers,
  finished,
}: {
  id: string;
  workerId: string | null;
  workers: readonly { value: string; label: string }[];
  finished: boolean;
}) {
  const [state, action, pending] = useActionState(assignComplaint, initialFormState);
  const [routeState, routeAction, routing] = useActionState(routeComplaint, initialFormState);
  const [choice, setChoice] = useState(workerId ?? "");

  if (finished) return null;
  return (
    <div className="space-y-3">
      <form action={action} className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="id" value={id} />
        <div className="min-w-48 flex-1">
          <Select
            id={`assign-${id}`}
            name="worker_id"
            label="Worker"
            placeholder="Nobody"
            options={workers}
            value={choice}
            onChange={(event) => setChoice(event.target.value)}
          />
        </div>
        <Button
          type="submit"
          size="md"
          variant="secondary"
          loading={pending}
          disabled={choice === (workerId ?? "")}
        >
          {choice ? "Assign" : "Unassign"}
        </Button>
      </form>
      {!workerId && (
        <form action={routeAction}>
          <input type="hidden" name="id" value={id} />
          <Button type="submit" size="sm" variant="ghost" loading={routing}>
            Find a worker automatically
          </Button>
        </form>
      )}
      <Announce state={state} />
      <Announce state={routeState} />
    </div>
  );
}

export function CommentForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState(commentOnComplaint, initialFormState);
  return (
    <form key={state.id} action={action} noValidate className="space-y-2">
      <input type="hidden" name="id" value={id} />
      <Textarea
        id={`comment-${id}`}
        name="note"
        label="Add a comment"
        rows={2}
        defaultValue={state.status === "error" ? (state.values?.note ?? "") : ""}
        maxLength={2000}
        error={state.fieldErrors.note?.[0]}
      />
      <div className="flex items-center justify-between gap-3">
        <Announce state={state} />
        <Button type="submit" size="sm" variant="secondary" loading={pending}>
          Comment
        </Button>
      </div>
    </form>
  );
}

/** Priority and whether the worker may see the resident's phone. */
export function PriorityForm({
  id,
  priority,
  shareResidentPhone,
  hasResident,
}: {
  id: string;
  priority: ComplaintPriority;
  shareResidentPhone: boolean;
  hasResident: boolean;
}) {
  const [state, action, pending] = useActionState(updateComplaint, initialFormState);
  return (
    <form key={state.id} action={action} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <Select
        id={`priority-${id}`}
        name="priority"
        label="Priority"
        options={PRIORITY_OPTIONS}
        defaultValue={priority}
        hint="Urgent ones stand out in the list."
      />
      {hasResident && (
        <Checkbox
          id={`share-${id}`}
          name="share_resident_phone"
          label="Show the resident's name and phone on the job link"
          defaultChecked={shareResidentPhone}
        />
      )}
      <div className="flex items-center justify-between gap-3">
        <Announce state={state} />
        <Button type="submit" size="sm" variant="secondary" loading={pending}>
          Save
        </Button>
      </div>
    </form>
  );
}

/** Photos go with the form; anything larger goes straight to Storage. */
async function sendComplaintFile(previous: FormState, formData: FormData): Promise<FormState> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size <= FORM_FILE_MAX_BYTES) {
    return uploadComplaintFile(previous, formData);
  }
  const problem = (message: string) => formFailure(undefined, undefined, { file: [message] });
  if (file.size > COMPLAINT_VIDEO_MAX_BYTES) return problem("A video must be 20 MB or smaller");

  const id = String(formData.get("id"));
  const target = await startComplaintUpload(id, file.type);
  if ("error" in target) return problem(target.error);
  try {
    const response = await fetch(target.url, {
      method: "PUT",
      headers: { "content-type": file.type },
      body: file,
    });
    if (!response.ok) return problem("The file could not be uploaded. Try again.");
  } catch {
    return problem("The upload was interrupted. Check your connection and try again.");
  }
  return finishComplaintUpload(id, target.path);
}

export function UploadForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState(sendComplaintFile, initialFormState);
  return (
    <form key={state.id} action={action} className="space-y-2">
      <input type="hidden" name="id" value={id} />
      <Input
        id={`file-${id}`}
        name="file"
        type="file"
        label="Add a photo or video"
        accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime"
        onChange={(event) =>
          void shrinkInputFiles(event.currentTarget, { limit: COMPLAINT_VIDEO_MAX_BYTES })
        }
        hint="Up to 5 photos, and 1 video of up to 20 MB."
        error={state.fieldErrors.file?.[0]}
      />
      <div className="flex items-center justify-between gap-3">
        <Announce state={state} />
        <Button type="submit" size="sm" variant="secondary" loading={pending}>
          Upload
        </Button>
      </div>
    </form>
  );
}

/**
 * Creates a job link for an outside worker (E15-T8). The token is shown
 * once; the owner sends it by WhatsApp or SMS from their own phone.
 */
export function JobLinkPanel({
  id,
  workerName,
  workerPhone,
  hasLink,
}: {
  id: string;
  workerName: string;
  workerPhone: string | null;
  hasLink: boolean;
}) {
  const [state, action, pending] = useActionState<FormState & { token?: string }, FormData>(
    createJobLink,
    initialFormState,
  );
  const [copied, setCopied] = useState(false);
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  const url = state.token ? `${origin}/job/${state.token}` : null;
  const message = url ? `Hello ${workerName}, a new job for you: ${url}` : "";

  return (
    <div className="space-y-3">
      {url ? (
        <div className="space-y-2">
          <Alert tone="success">{state.message}</Alert>
          <Input id={`job-url-${id}`} label="Job link" value={url} readOnly />
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={async () => {
                await navigator.clipboard.writeText(url);
                setCopied(true);
              }}
            >
              {copied ? "Copied" : "Copy link"}
            </Button>
            {workerPhone && (
              <a
                href={whatsappLink(message, workerPhone)}
                target="_blank"
                rel="noreferrer"
                className={buttonClass({ variant: "secondary", size: "sm" })}
              >
                Send on WhatsApp
              </a>
            )}
          </div>
        </div>
      ) : (
        <form action={action} className="space-y-2">
          <input type="hidden" name="id" value={id} />
          <p className="text-sm text-slate-600">
            {hasLink
              ? "A link is live. A new one replaces it, and the old one stops working."
              : `${workerName} can see the job and update it from a link, without an account.`}
          </p>
          {state.status === "error" && <Announce state={state} />}
          <Button type="submit" size="sm" variant="secondary" loading={pending}>
            {hasLink ? "Make a new link" : "Create job link"}
          </Button>
        </form>
      )}
    </div>
  );
}

/** What the repair cost and who pays (E15-T9). Owners only. */
export function CostsDialog({
  id,
  costs,
  residents,
  defaultResidentId,
}: {
  id: string;
  costs: { labour: number; material: number; vendorCharge: number; payer: "hostel" | "resident" };
  residents: readonly { value: string; label: string }[];
  defaultResidentId: string | null;
}) {
  const [state, action, pending] = useActionState(saveComplaintCosts, initialFormState);
  const { open, setOpen } = useDialog(state);
  const [payer, setPayer] = useState<string>(state.values?.payer || costs.payer);
  const formId = `costs-${id}`;
  const value = (name: string, paise: number) =>
    state.values?.[name] ?? (paise ? paiseToInput(paise) : "");

  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
        Edit costs
      </Button>
      {state.status === "success" && <Announce state={state} />}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Repair costs"
        description="When the resident pays, the total is added to their next invoice."
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form={formId} loading={pending}>
              Save costs
            </Button>
          </>
        }
      >
        <form key={state.id} id={formId} action={action} noValidate className="space-y-4">
          {state.formError && <Alert tone="error">{state.formError}</Alert>}
          <input type="hidden" name="id" value={id} />
          <div className="grid gap-4 sm:grid-cols-3">
            <Input
              id={`${formId}-labour`}
              name="labour_cost"
              label="Labour (₹)"
              inputMode="decimal"
              defaultValue={value("labour_cost", costs.labour)}
              error={state.fieldErrors.labour_cost?.[0]}
            />
            <Input
              id={`${formId}-material`}
              name="material_cost"
              label="Materials (₹)"
              inputMode="decimal"
              defaultValue={value("material_cost", costs.material)}
              error={state.fieldErrors.material_cost?.[0]}
            />
            <Input
              id={`${formId}-vendor`}
              name="vendor_charge"
              label="Worker's charge (₹)"
              inputMode="decimal"
              defaultValue={value("vendor_charge", costs.vendorCharge)}
              error={state.fieldErrors.vendor_charge?.[0]}
            />
          </div>
          <Select
            id={`${formId}-payer`}
            name="payer"
            label="Who pays"
            options={[
              { value: "hostel", label: "The hostel" },
              { value: "resident", label: "A resident (for example, damage they caused)" },
            ]}
            value={payer}
            onChange={(event) => setPayer(event.target.value)}
            error={state.fieldErrors.payer?.[0]}
          />
          {payer === "resident" && (
            <Select
              id={`${formId}-resident`}
              name="resident_id"
              label="Resident"
              placeholder="Choose the resident"
              options={residents}
              defaultValue={state.values?.resident_id || defaultResidentId || ""}
              required
              error={state.fieldErrors.resident_id?.[0]}
            />
          )}
        </form>
      </Modal>
    </>
  );
}

/** Money paid to the job's worker: a log, not a payment (E15-T9). */
export function PayoutDialog({ id, workerName }: { id: string; workerName: string }) {
  const [state, action, pending] = useActionState(recordVendorPayout, initialFormState);
  const { open, setOpen } = useDialog(state);
  const formId = `payout-${id}`;
  const today = todayIst();
  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
        Record payment to worker
      </Button>
      {state.status === "success" && <Announce state={state} />}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`Payment to ${workerName}`}
        description="Record money already paid. No money moves through the app."
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form={formId} loading={pending}>
              Record payment
            </Button>
          </>
        }
      >
        <form key={state.id} id={formId} action={action} noValidate className="space-y-4">
          {state.formError && <Alert tone="error">{state.formError}</Alert>}
          <input type="hidden" name="id" value={id} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              id={`${formId}-amount`}
              name="amount"
              label="Amount (₹)"
              inputMode="decimal"
              defaultValue={state.values?.amount ?? ""}
              required
              error={state.fieldErrors.amount?.[0]}
            />
            <Input
              id={`${formId}-date`}
              name="paid_at"
              type="date"
              label="Paid on"
              max={today}
              defaultValue={state.values?.paid_at || today}
              required
              error={state.fieldErrors.paid_at?.[0]}
            />
            <Select
              id={`${formId}-mode`}
              name="mode"
              label="Mode"
              placeholder="Choose a mode"
              options={PAYOUT_MODE_OPTIONS}
              defaultValue={state.values?.mode ?? ""}
              required
              error={state.fieldErrors.mode?.[0]}
            />
            <Input
              id={`${formId}-reference`}
              name="reference"
              label="Reference"
              defaultValue={state.values?.reference ?? ""}
              hint="Optional. UPI ID or cheque number."
              maxLength={100}
              error={state.fieldErrors.reference?.[0]}
            />
          </div>
        </form>
      </Modal>
    </>
  );
}

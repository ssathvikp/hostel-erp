"use client";

import { useActionState, useEffect, useState } from "react";

import { Alert, Button, Input, Modal, Textarea } from "@/components/ui";
import { formatPaise, paiseToInput } from "@/lib/money";
import { todayIst } from "@/lib/validation";
import { initialFormState } from "@/lib/validation/result";

import { confirmClaim, rejectClaim } from "../actions";

const REASONS = [
  "The money has not reached our account",
  "The amount is different",
  "The reference is wrong",
];

interface Claim {
  id: string;
  residentName: string;
  amount: number;
  paidOn: string;
  reference: string;
}

/** The two answers to "I have paid", after looking at the bank. */
export function ClaimDialogs({ claim }: { claim: Claim }) {
  return (
    <div className="flex gap-2 *:flex-1 md:*:flex-none">
      <ReceivedDialog claim={claim} />
      <NotReceivedDialog claim={claim} />
    </div>
  );
}

function ReceivedDialog({ claim }: { claim: Claim }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(confirmClaim, initialFormState);
  const formId = `received-${claim.id}`;
  const money = formatPaise(claim.amount);

  useEffect(() => {
    if (state.status === "success") setOpen(false);
  }, [state]);

  return (
    <>
      <Button
        size="sm"
        onClick={() => setOpen(true)}
        aria-label={`Received: ${money} from ${claim.residentName}`}
      >
        Received
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="The money is in the bank"
        description={`${money} will be recorded for ${claim.residentName}, with a receipt. Correct anything the bank shows differently.`}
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
          <input type="hidden" name="id" value={claim.id} />
          <Input
            id={`${formId}-amount`}
            name="amount"
            label="Amount (₹)"
            inputMode="decimal"
            required
            defaultValue={state.values?.amount ?? paiseToInput(claim.amount)}
            error={state.fieldErrors.amount?.[0]}
          />
          <Input
            id={`${formId}-date`}
            name="paid_on"
            type="date"
            label="Received on"
            max={todayIst()}
            required
            defaultValue={state.values?.paid_on ?? claim.paidOn}
            error={state.fieldErrors.paid_on?.[0]}
          />
          <Input
            id={`${formId}-reference`}
            name="reference"
            label="UPI reference"
            inputMode="numeric"
            autoComplete="off"
            required
            defaultValue={state.values?.reference ?? claim.reference}
            error={state.fieldErrors.reference?.[0]}
          />
        </form>
      </Modal>
    </>
  );
}

function NotReceivedDialog({ claim }: { claim: Claim }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(rejectClaim, initialFormState);
  const [reason, setReason] = useState("");
  const formId = `rejected-${claim.id}`;

  useEffect(() => {
    if (state.status === "success") setOpen(false);
  }, [state]);

  return (
    <>
      <Button
        size="sm"
        variant="secondary"
        onClick={() => setOpen(true)}
        aria-label={`Not received: ${formatPaise(claim.amount)} from ${claim.residentName}`}
      >
        Not received
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="The money did not arrive"
        description={`${claim.residentName} will read this reason on their page and can send the payment again.`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form={formId} variant="danger" loading={pending}>
              Mark not received
            </Button>
          </>
        }
      >
        <form id={formId} action={action} noValidate className="space-y-4">
          {state.formError && <Alert tone="error">{state.formError}</Alert>}
          <input type="hidden" name="id" value={claim.id} />
          <div className="flex flex-wrap gap-2">
            {REASONS.map((text) => (
              <Button key={text} size="sm" variant="secondary" onClick={() => setReason(text)}>
                {text}
              </Button>
            ))}
          </div>
          <Textarea
            id={`${formId}-reason`}
            name="reason"
            label="Reason"
            rows={2}
            maxLength={300}
            required
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            error={state.fieldErrors.reason?.[0]}
          />
        </form>
      </Modal>
    </>
  );
}

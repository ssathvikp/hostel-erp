"use client";

import { useActionState } from "react";

import { Button } from "@/components/ui";
import { initialFormState } from "@/lib/validation/result";

import { saveDepositAmount } from "../actions";

/** Stops asking new residents of one sharing type for a deposit. */
export function StopDepositButton({ type, label }: { type: string; label: string }) {
  const [state, action, pending] = useActionState(saveDepositAmount, initialFormState);
  return (
    <form action={action}>
      <input type="hidden" name="sharing_type" value={type} />
      <input type="hidden" name="amount" value="" />
      <Button
        type="submit"
        variant="secondary"
        size="sm"
        loading={pending}
        aria-label={`Stop asking for a deposit: ${label}`}
      >
        Stop asking
      </Button>
      {state.formError && <span className="text-xs text-red-700">{state.formError}</span>}
    </form>
  );
}

"use client";

import { useActionState, useState } from "react";

import { Alert, Button, Modal } from "@/components/ui";
import { initialFormState } from "@/lib/validation/result";

import { setResidentLeft } from "../actions";

/**
 * For someone without a bed: says they have left, or brings them back.
 * Vacating a bed already says so for most people.
 */
export function ResidentLeft({
  resident,
  left,
}: {
  resident: { id: string; name: string };
  left: boolean;
}) {
  const [state, action, pending] = useActionState(setResidentLeft, initialFormState);
  const [asking, setAsking] = useState(false);
  const fields = (
    <>
      <input type="hidden" name="resident_id" value={resident.id} />
      <input type="hidden" name="left" value={left ? "no" : "yes"} />
    </>
  );

  return (
    <div className="space-y-3">
      {state.formError && <Alert tone="error">{state.formError}</Alert>}
      {state.status === "success" && <Alert tone="success">{state.message}</Alert>}
      {left ? (
        <form action={action}>
          {fields}
          <Button type="submit" size="sm" loading={pending}>
            Bring back
          </Button>
        </form>
      ) : (
        <Button variant="secondary" size="sm" loading={pending} onClick={() => setAsking(true)}>
          They have left
        </Button>
      )}
      <Modal
        open={asking}
        onClose={() => setAsking(false)}
        title={`Has ${resident.name} left?`}
        description="They come off the residents list. You can still find them by searching, and bring them back."
        footer={
          <>
            <Button variant="secondary" onClick={() => setAsking(false)}>
              Cancel
            </Button>
            <form action={action} onSubmit={() => setAsking(false)}>
              {fields}
              <Button type="submit" loading={pending} className="w-full">
                Yes, they have left
              </Button>
            </form>
          </>
        }
      />
    </div>
  );
}

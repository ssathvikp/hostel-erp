"use client";

import { useActionState } from "react";

import { Alert, Button, Input, Textarea } from "@/components/ui";
import { tError } from "@/features/resident-home/i18n";
import { useT } from "@/features/resident-home/i18n/client";
import { addDays } from "@/lib/days";
import { todayIst } from "@/lib/validation";
import { initialFormState } from "@/lib/validation/result";

import { tellLeaving, tellStaying } from "../home-actions";

/** The day a resident moves out, told to the hostel from their own page. */
export function LeavingForm({ token }: { token: string }) {
  const t = useT();
  const [state, action, pending] = useActionState(tellLeaving, initialFormState);
  const today = todayIst();
  return (
    <form key={state.id} action={action} noValidate className="space-y-4">
      <input type="hidden" name="token" value={token} />
      {state.formError && <Alert tone="error">{t(state.formError)}</Alert>}
      <Input
        id="leave_on"
        name="leave_on"
        type="date"
        label={t("The day you move out")}
        min={today}
        max={addDays(today, 365)}
        required
        defaultValue={state.values?.leave_on ?? ""}
        error={tError(t, state.fieldErrors.leave_on?.[0])}
      />
      <Textarea
        id="note"
        name="note"
        rows={3}
        maxLength={500}
        label={t("Anything the hostel should know (optional)")}
        defaultValue={state.values?.note ?? ""}
        error={tError(t, state.fieldErrors.note?.[0])}
      />
      <Button type="submit" className="w-full" loading={pending}>
        {t("Tell the hostel")}
      </Button>
    </form>
  );
}

export function StayingForm({ token }: { token: string }) {
  const t = useT();
  const [state, action, pending] = useActionState(tellStaying, initialFormState);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="token" value={token} />
      {state.formError && <Alert tone="error">{t(state.formError)}</Alert>}
      <Button type="submit" variant="secondary" className="w-full" loading={pending}>
        {t("I am staying")}
      </Button>
    </form>
  );
}

"use client";

import { useActionState, useState } from "react";

import { Alert, Button, Checkbox, Input, Modal, Select, Textarea } from "@/components/ui";
import { shrinkInputFiles } from "@/lib/images/shrink";
import { initialFormState, type FormState } from "@/lib/validation/result";

import { pinNotice, postNotice, removeNotice } from "../actions";
import { NOTICE_KIND_OPTIONS, NOTICE_STAY_OPTIONS, usualStay } from "../options";

/** Posts to the board: a message, a photo or PDF, or both. */
export function NoticeForm({
  today,
  draft,
}: {
  today: string;
  /** Text to start from, written on the messages page. */
  draft?: { title: string; body: string } | null;
}) {
  const [state, action, pending] = useActionState(postNotice, initialFormState);
  return (
    <form key={state.id} action={action} noValidate className="space-y-4">
      <NoticeFields today={today} draft={draft} state={state} />
      <Button type="submit" loading={pending}>
        Post to residents
      </Button>
    </form>
  );
}

/** Starts again with the form, after each answer from the server. */
function NoticeFields({
  today,
  draft,
  state,
}: {
  today: string;
  draft?: { title: string; body: string } | null;
  state: FormState;
}) {
  const [kind, setKind] = useState(state.values?.kind || (draft ? "notice" : "menu"));
  // Follows the kind until someone chooses.
  const [chosen, setChosen] = useState(state.values?.stay);
  const stay = chosen || usualStay(kind);
  return (
    <>
      {state.formError && <Alert tone="error">{state.formError}</Alert>}
      {state.status === "success" && <Alert tone="success">{state.message}</Alert>}
      <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
        <Select
          id="kind"
          name="kind"
          label="What is it?"
          required
          options={NOTICE_KIND_OPTIONS}
          value={kind}
          onChange={(event) => setKind(event.target.value)}
          error={state.fieldErrors.kind?.[0]}
        />
        <Input
          id="title"
          label="Title"
          required
          maxLength={120}
          placeholder="This week's food menu"
          defaultValue={state.values?.title ?? draft?.title ?? ""}
          error={state.fieldErrors.title?.[0]}
        />
      </div>
      <Textarea
        id="body"
        name="body"
        label="Message"
        rows={5}
        maxLength={4000}
        defaultValue={state.values?.body ?? draft?.body ?? ""}
        hint="Line breaks are kept, so a menu can go one meal to a line."
        error={state.fieldErrors.body?.[0]}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          id="file"
          name="file"
          type="file"
          accept="application/pdf,image/jpeg,image/png,image/webp"
          label="Photo or PDF"
          hint="Optional. For example, a photo of the printed menu. Up to 4 MB."
          onChange={(event) => void shrinkInputFiles(event.currentTarget)}
          error={state.fieldErrors.file?.[0]}
        />
        <div className="space-y-4">
          <Select
            id="stay"
            name="stay"
            label="How long should it stay?"
            required
            options={NOTICE_STAY_OPTIONS}
            value={stay}
            onChange={(event) => setChosen(event.target.value)}
            hint={
              stay === "always" ? undefined : "After that it leaves residents' pages by itself."
            }
            error={state.fieldErrors.stay?.[0]}
          />
          {stay === "date" && (
            <Input
              id="show_until"
              name="show_until"
              type="date"
              min={today}
              required
              label="Last day to show it"
              defaultValue={state.values?.show_until ?? ""}
              error={state.fieldErrors.show_until?.[0]}
            />
          )}
        </div>
      </div>
      <Checkbox
        id="pinned"
        name="pinned"
        label="Keep at the top"
        defaultChecked={state.values?.pinned === "on"}
      />
    </>
  );
}

/** Pin or unpin, and remove, for one notice. */
export function NoticeControls({
  id,
  title,
  pinned,
}: {
  id: string;
  title: string;
  pinned: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [pinState, pin, pinning] = useActionState(pinNotice, initialFormState);
  const [removeState, remove, removing] = useActionState(removeNotice, initialFormState);
  const error = pinState.formError ?? removeState.formError;

  return (
    <div className="space-y-2">
      {error && <Alert tone="error">{error}</Alert>}
      <div className="flex flex-wrap gap-2">
        <form action={pin}>
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="pinned" value={String(!pinned)} />
          <Button
            type="submit"
            size="sm"
            variant="secondary"
            loading={pinning}
            aria-label={pinned ? `Unpin ${title}` : `Keep ${title} at the top`}
          >
            {pinned ? "Unpin" : "Keep at top"}
          </Button>
        </form>
        <Button
          size="sm"
          variant="secondary"
          aria-label={`Remove ${title}`}
          onClick={() => setOpen(true)}
        >
          Remove
        </Button>
      </div>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`Remove “${title}”?`}
        description="Residents stop seeing it at once, and its photo or PDF is deleted. This cannot be undone."
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Keep it
            </Button>
            <Button type="submit" form={`remove-notice-${id}`} variant="danger" loading={removing}>
              Remove
            </Button>
          </>
        }
      >
        <form id={`remove-notice-${id}`} action={remove}>
          <input type="hidden" name="id" value={id} />
        </form>
      </Modal>
    </div>
  );
}

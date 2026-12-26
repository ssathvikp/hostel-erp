"use client";

import { useActionState, useState } from "react";

import { Alert, Button, CopyButton, Modal, Textarea } from "@/components/ui";
import { ResidentComplaintForm } from "@/features/resident-complaints/components/ResidentForms";
import { initialFormState } from "@/lib/validation/result";
import { whatsappLink } from "@/lib/whatsapp";

import {
  answerQuestion,
  askQuestion,
  giveConsent,
  makeResidentLink,
  raiseFromHome,
  skipMeal,
} from "../actions";

/** The room page's complaint form, sent through the resident's own link. */
export function HomeComplaintForm({
  token,
  categories,
}: {
  token: string;
  categories: { id: string; name: string }[];
}) {
  return <ResidentComplaintForm token={token} categories={categories} submit={raiseFromHome} />;
}

export function AskForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(askQuestion, initialFormState);
  return (
    <form key={state.id} action={action} noValidate className="space-y-4">
      <input type="hidden" name="token" value={token} />
      {state.formError && <Alert tone="error">{state.formError}</Alert>}
      {state.status === "success" && <Alert tone="success">{state.message}</Alert>}
      <Textarea
        id="question"
        name="question"
        label="Your question"
        required
        rows={3}
        maxLength={1000}
        defaultValue={state.values?.question ?? ""}
        hint="For example: can I move to a two-sharing room next month?"
        error={state.fieldErrors.question?.[0]}
      />
      <Button type="submit" className="w-full" loading={pending}>
        Send question
      </Button>
    </form>
  );
}

/** Skip one coming meal, or eat it after all. */
export function SkipMealForm({
  token,
  day,
  meal,
  label,
  skipping,
}: {
  token: string;
  day: string;
  meal: string;
  label: string;
  skipping: boolean;
}) {
  const [state, action, pending] = useActionState(skipMeal, initialFormState);
  return (
    <form action={action} className="shrink-0 text-right">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="day" value={day} />
      <input type="hidden" name="meal" value={meal} />
      <input type="hidden" name="skip" value={String(!skipping)} />
      <Button
        type="submit"
        size="sm"
        variant="secondary"
        loading={pending}
        aria-label={skipping ? `Skipping. Undo: ${label}` : `Skip ${label}`}
      >
        {skipping ? "Skipping. Undo" : "Skip"}
      </Button>
      {state.formError && <p className="mt-1 text-xs text-red-700">{state.formError}</p>}
    </form>
  );
}

export function ConsentForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(giveConsent, initialFormState);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="token" value={token} />
      {state.formError && <Alert tone="error">{state.formError}</Alert>}
      <Button type="submit" className="w-full" variant="secondary" loading={pending}>
        I have read it and I agree
      </Button>
    </form>
  );
}

/** Staff answer, or correct an answer already sent. */
export function AnswerForm({ id, answer }: { id: string; answer: string | null }) {
  const [state, action, pending] = useActionState(answerQuestion, initialFormState);
  return (
    <form key={state.id} action={action} noValidate className="space-y-3">
      <input type="hidden" name="id" value={id} />
      {state.formError && <Alert tone="error">{state.formError}</Alert>}
      <Textarea
        id={`answer-${id}`}
        name="answer"
        label={answer ? "Correct the answer" : "Answer"}
        required
        rows={2}
        maxLength={2000}
        defaultValue={state.values?.answer ?? answer ?? ""}
        error={state.fieldErrors.answer?.[0]}
      />
      <Button type="submit" size="sm" loading={pending}>
        {answer ? "Save" : "Send answer"}
      </Button>
    </form>
  );
}

/** On a resident's record: make their personal link, then share or replace it. */
export function ResidentLinkPanel({
  residentId,
  residentName,
  phone,
  hostelName,
  url,
  qrSvg,
}: {
  residentId: string;
  residentName: string;
  phone: string | null;
  hostelName: string;
  url: string | null;
  qrSvg: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(makeResidentLink, initialFormState);

  if (!url || !qrSvg) {
    return (
      <form action={action} className="space-y-3">
        <input type="hidden" name="resident_id" value={residentId} />
        {state.formError && <Alert tone="error">{state.formError}</Alert>}
        <p className="text-sm text-slate-600">
          Give {residentName} a page of their own: their rent, the food menu, your notices, their
          room, and their complaints and questions. They need no account or password.
        </p>
        <Button type="submit" size="sm" loading={pending}>
          Make their link
        </Button>
      </form>
    );
  }

  const message = `Hello ${residentName}, this is your page for ${hostelName}: your rent, the food menu, notices, and where to report a problem or ask a question. Please keep the link to yourself. ${url}`;
  return (
    <div className="space-y-3">
      {state.status === "success" && <Alert tone="success">{state.message}</Alert>}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <div
          className="size-36 shrink-0 [&_svg]:size-full"
          // Inline SVG made on the server by the qrcode library.
          dangerouslySetInnerHTML={{ __html: qrSvg }}
        />
        <div className="min-w-0 space-y-2 text-sm text-slate-700">
          <p>
            Only for {residentName}: anyone with this link can see their page, including what they
            owe, and report problems in their name. It stops working when they leave their bed.
          </p>
          <p className="font-mono text-xs break-all">{url}</p>
          <div className="flex flex-wrap gap-2">
            {phone && (
              <a
                href={whatsappLink(message, phone)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-8 items-center rounded-md border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-50"
              >
                Send on WhatsApp
              </a>
            )}
            <CopyButton text={url} />
            <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
              Replace link
            </Button>
          </div>
        </div>
      </div>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`Replace ${residentName}'s link`}
        description="Do this if their phone is lost or the link was passed around. The current link stops working at once; send them the new one."
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Keep the current link
            </Button>
            <Button
              type="submit"
              form="replace-resident-link"
              loading={pending}
              onClick={() => setTimeout(() => setOpen(false), 0)}
            >
              Make a new link
            </Button>
          </>
        }
      >
        <form id="replace-resident-link" action={action}>
          <input type="hidden" name="resident_id" value={residentId} />
          <input type="hidden" name="regenerate" value="true" />
        </form>
      </Modal>
      {state.formError && <Alert tone="error">{state.formError}</Alert>}
    </div>
  );
}

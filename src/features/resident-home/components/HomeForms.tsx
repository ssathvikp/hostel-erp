"use client";

import { useActionState, useState } from "react";

import { Alert, Button, buttonClass, CopyButton, Modal } from "@/components/ui";
import { ResidentComplaintForm } from "@/features/resident-complaints/components/ResidentForms";
import { initialFormState } from "@/lib/validation/result";
import { whatsappLink } from "@/lib/whatsapp";

import { makeResidentLink, raiseFromHome } from "../actions";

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
          room, and their complaints, and messages to you. They need no password to open it.
        </p>
        <Button type="submit" size="sm" loading={pending}>
          Make their link
        </Button>
      </form>
    );
  }

  const message = `Hello ${residentName}, this is your page for ${hostelName}: your rent, the food menu, notices, and where to report a problem or write to us. Please keep the link to yourself. ${url}`;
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
                className={buttonClass({ variant: "secondary", size: "sm" })}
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
        description="Do this if their phone is lost or the link was passed around. The current link stops working at once, and they are signed out on every phone; send them the new one. A password they chose from the current link is removed too."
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

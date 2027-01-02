"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";

import { Alert, Button, buttonClass, CopyButton, Modal } from "@/components/ui";
import { initialFormState } from "@/lib/validation/result";
import { whatsappLink } from "@/lib/whatsapp";

import { manageResidentAccount } from "../actions";

/** Shows its own progress, not that of the forms beside it. */
function TaskButton({ label, variant }: { label: string; variant: "primary" | "secondary" }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" size="sm" variant={variant} loading={pending}>
      {label}
    </Button>
  );
}

/** What the office can do with a resident's username. Never with the password. */
export function AccountControls({
  residentId,
  residentName,
  phone,
  hostelName,
  signInUrl,
  account,
}: {
  residentId: string;
  residentName: string;
  phone: string;
  hostelName: string;
  signInUrl: string;
  account: {
    username: string;
    isOn: boolean;
    hasPassword: boolean;
    /** The username no longer says their name, room and bed. */
    outdated: boolean;
  } | null;
}) {
  const [state, action, pending] = useActionState(manageResidentAccount, initialFormState);
  const [open, setOpen] = useState(false);
  const url = account?.isOn ? state.values?.url : undefined;
  const renamed = account && state.values?.username === account.username;

  const task = (name: string, label: string, variant: "primary" | "secondary" = "secondary") => (
    <form action={action}>
      <input type="hidden" name="resident_id" value={residentId} />
      <input type="hidden" name="task" value={name} />
      <TaskButton label={label} variant={variant} />
    </form>
  );
  const send = (message: string) => (
    <a
      href={whatsappLink(message, phone)}
      target="_blank"
      rel="noreferrer"
      className={buttonClass({ size: "sm" })}
    >
      Send on WhatsApp
    </a>
  );

  return (
    <div className="space-y-4">
      {state.formError && <Alert tone="error">{state.formError}</Alert>}
      {state.status === "success" && <Alert tone="success">{state.message}</Alert>}

      {!account && (
        <>
          <p className="text-sm text-slate-600">
            Let {residentName} sign in from any phone. They choose their own password; nobody at the
            hostel sees it. Their private link keeps working.
          </p>
          {task("create", "Create username", "primary")}
        </>
      )}

      {account && url && (
        <div className="space-y-2 border-l-[3px] border-brand-600 pl-3 text-sm text-slate-700">
          <p>
            Only for {residentName}. They open it and choose a password. It works once, for 7 days.
          </p>
          <p className="font-mono text-xs break-all">{url}</p>
          <div className="flex flex-wrap gap-2">
            {send(
              `Hello ${residentName}, you can now sign in to your page for ${hostelName}. Your username is ${account.username}. Choose your password here: ${url} The link works once, for 7 days. Do not share it. After that, sign in at ${signInUrl}`,
            )}
            <CopyButton text={url} />
          </div>
        </div>
      )}

      {account && renamed && (
        <div>
          {send(
            `Hello ${residentName}, your username for ${hostelName} is now ${account.username}. Your password is the same. Sign in at ${signInUrl}`,
          )}
        </div>
      )}

      {account?.outdated && (
        <div className="space-y-2 text-sm text-slate-700">
          <p>
            Their name, room or bed has changed. The username stays the same until you update it.
          </p>
          {task("username", "Update username")}
        </div>
      )}

      {account?.isOn && (
        <>
          <div className="flex flex-wrap gap-2">
            {task("link", "New set-up link")}
            <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
              Turn off sign-in
            </Button>
          </div>
          <p className="text-sm text-slate-600">
            {account.hasPassword
              ? "Forgot the password? Send a new set-up link. The present password works until they use it."
              : "Link lost or too old? Make a new one. The earlier link stops."}
          </p>
        </>
      )}
      {account && !account.isOn && task("on", "Turn on sign-in")}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`Turn off ${residentName}'s sign-in`}
        description="Use this if a phone is lost. They are signed out on every phone at once. Their username and password are kept for when you turn it on again. The private link is separate: replace it too if it may be in the wrong hands."
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Keep it on
            </Button>
            <Button
              type="submit"
              form="turn-off-resident-account"
              loading={pending}
              onClick={() => setTimeout(() => setOpen(false), 0)}
            >
              Turn off
            </Button>
          </>
        }
      >
        <form id="turn-off-resident-account" action={action}>
          <input type="hidden" name="resident_id" value={residentId} />
          <input type="hidden" name="task" value="off" />
        </form>
      </Modal>
    </div>
  );
}

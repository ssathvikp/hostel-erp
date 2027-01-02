"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";

import { Alert, Button, Checkbox, Select, Textarea } from "@/components/ui";
import { formatPaise } from "@/lib/money";
import { initialFormState } from "@/lib/validation/result";

import { sendMassMessage } from "../actions";
import type { AudiencePerson } from "../queries";
import {
  formatDue,
  renderMessage,
  unknownFieldMessage,
  unknownFields,
  type MessageAudience,
  type MessageKind,
} from "../render";
import { FEE_MESSAGES, MESSAGE_TEMPLATES } from "../templates";
import { PeoplePicker } from "./PeoplePicker";

const FIELDS: { label: string; field: string; only?: "fees" | "general" }[] = [
  { label: "Name", field: "{name}" },
  { label: "Room", field: "{room}" },
  { label: "Amount to pay", field: "{amount}" },
  { label: "Due date", field: "{date}", only: "fees" },
  { label: "Their page link", field: "{link}", only: "general" },
  { label: "Hostel name", field: "{hostel}" },
];

const AUDIENCE_OPTIONS: { value: MessageAudience; label: string }[] = [
  { value: "everyone", label: "Everyone" },
  { value: "floor", label: "One floor" },
  { value: "room", label: "One room" },
  { value: "chosen", label: "Residents I choose" },
  { value: "owing", label: "Residents with pending fees" },
];

const floorLabel = (floor: number) => (floor === 0 ? "Ground floor" : `Floor ${floor}`);
const peopleCount = (count: number) => `${count} ${count === 1 ? "person" : "people"}`;
const byId = (list: readonly AudiencePerson[]) => list.map((person) => person.id).join(",");

/** Not crypto.randomUUID: a phone opening the app over plain http has none. */
function newRequestId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}

/**
 * Write it and choose who gets it, then see exactly who that is before it
 * goes. A fee message opens with its text written and its people ticked.
 */
export function MessageComposer({
  kind,
  hostelName,
  people,
  canSms,
  smsTest,
}: {
  kind: MessageKind;
  hostelName: string;
  people: readonly AudiencePerson[];
  /** SMS is set up, and this person may spend money on it. */
  canSms: boolean;
  /** SMS is only written to the log, not sent. */
  smsTest: boolean;
}) {
  const [state, action, pending] = useActionState(sendMassMessage, initialFormState);
  const fees = kind === "general" ? null : FEE_MESSAGES[kind];
  const [title, setTitle] = useState<string>(fees?.title ?? "");
  const [body, setBody] = useState<string>(fees?.body ?? "");
  const [audience, setAudience] = useState<MessageAudience>(fees ? "owing" : "everyone");
  const [floor, setFloor] = useState("");
  const [room, setRoom] = useState("");
  /** Ticks the sender changed by hand. */
  const [changed, setChanged] = useState<Record<string, boolean>>({});
  const [problem, setProblem] = useState<{ body?: string; who?: string }>({});
  const [requestId, setRequestId] = useState<string | null>(null);
  const checkHeading = useRef<HTMLHeadingElement>(null);

  const fits = people.filter((person) => {
    if (fees) return person.feeGroup === kind;
    if (audience === "floor") return String(person.floor) === floor;
    if (audience === "room") return person.roomId === room;
    if (audience === "owing") return person.owed > 0;
    return true;
  });
  const ticked = (person: AudiencePerson) =>
    changed[person.id] ?? (audience !== "chosen" && !(fees && person.remindedAt));
  const chosen = fits.filter(ticked);
  const reminded = fees ? fits.filter((person) => person.remindedAt) : [];
  const unconfirmed =
    audience === "owing" ? people.filter((person) => person.feeGroup === "waiting") : [];
  const floors = [...new Set(people.map((person) => person.floor))].sort((a, b) => a - b);
  const rooms = [...new Map(people.map((person) => [person.roomId, person.roomNumber]))];
  const needsChoice = (audience === "floor" && !floor) || (audience === "room" && !room);
  const hasLink = body.includes("{link}");
  const noPage = chosen.filter((person) => !person.hasPage).length;
  const first = chosen[0];
  const checking = requestId !== null;

  useEffect(() => {
    if (checking) checkHeading.current?.focus();
  }, [checking]);

  const choose = (next: { audience?: MessageAudience; floor?: string; room?: string }) => {
    if (next.audience !== undefined) setAudience(next.audience);
    if (next.floor !== undefined) setFloor(next.floor);
    if (next.room !== undefined) setRoom(next.room);
    setChanged({});
    setProblem({});
  };

  const insert = (field: string) => {
    const box = document.getElementById("body") as HTMLTextAreaElement | null;
    const from = box?.selectionStart ?? body.length;
    const to = box?.selectionEnd ?? body.length;
    setBody(body.slice(0, from) + field + body.slice(to));
    requestAnimationFrame(() => {
      box?.focus();
      box?.setSelectionRange(from + field.length, from + field.length);
    });
  };

  const check = () => {
    const [unknown] = unknownFields(body, kind);
    const found = {
      body: !body.trim()
        ? "Write the message"
        : unknown !== undefined
          ? unknownFieldMessage(unknown)
          : undefined,
      who: needsChoice
        ? `Choose a ${audience}`
        : chosen.length === 0
          ? "Choose at least one person"
          : undefined,
    };
    setProblem(found);
    if (found.body) document.getElementById("body")?.focus();
    if (!found.body && !found.who) setRequestId(newRequestId());
  };

  const detail = (person: AudiencePerson) => (
    <>
      {(fees || audience === "owing") && (
        <span className="block text-slate-700">
          {fees && person.feeDue
            ? `${formatPaise(person.feeAmount)}, ${person.feeLate ? "late since" : "due"} ${formatDue(person.feeDue)}`
            : formatPaise(person.owed)}
        </span>
      )}
      {(fees || audience === "owing") && person.waiting > 0 && (
        <span className="block text-slate-700">
          Another {formatPaise(person.waiting)} is waiting to be confirmed
        </span>
      )}
      {fees && person.remindedAt && (
        <span className="block font-medium text-slate-900">Already reminded today</span>
      )}
    </>
  );

  const preview = first && (
    <p className="rounded-md border border-slate-300 bg-slate-100 p-4 text-sm break-words whitespace-pre-line text-slate-900">
      {renderMessage(body, hostelName, {
        ...first,
        owed: fees ? first.feeAmount : first.owed,
        due: first.feeDue,
        link: "(link to their page)",
      })}
    </p>
  );

  if (checking) {
    const repeat = state.fieldErrors.repeat?.[0];
    const error = state.formError ?? Object.values(state.fieldErrors).flat()[0];
    return (
      <form action={action} className="space-y-5">
        <h2
          ref={checkHeading}
          tabIndex={-1}
          className="text-lg font-semibold text-slate-900 outline-none"
        >
          Send this to {peopleCount(chosen.length)}?
        </h2>
        {repeat ? (
          <Alert tone="warning">{repeat}</Alert>
        ) : (
          error && <Alert tone="error">{error}</Alert>
        )}
        <div className="space-y-2">
          <p className="text-sm font-medium text-slate-700">
            {chosen.length > 1 ? `How ${first.fullName} reads it` : "The message"}
          </p>
          {preview}
        </div>
        <div className="space-y-2">
          <h3 className="text-sm font-medium text-slate-700">Who gets it</h3>
          <ul
            tabIndex={0}
            aria-label="Who gets it"
            className="max-h-72 divide-y divide-slate-200 overflow-y-auto rounded-md border border-slate-300"
          >
            {chosen.map((person) => (
              <li key={person.id} className="px-3 py-2 text-sm">
                <span className="block font-medium break-words text-slate-900">
                  {person.fullName}, room {person.roomNumber}
                </span>
                {detail(person)}
              </li>
            ))}
          </ul>
        </div>
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
          {hasLink ? (
            <li>
              This has the link to their own page in it, so you send it on WhatsApp, one by one, on
              the next screen.
            </li>
          ) : (
            <>
              <li>
                The app puts it on each person&apos;s own page now. Phones with notifications on get
                one.
              </li>
              {noPage > 0 && (
                <li>
                  {noPage === 1 ? "1 person has" : `${noPage} people have`} not been given a link to
                  their page yet, so they cannot see it until you send them one.
                </li>
              )}
            </>
          )}
          {fees && (
            <li>Amounts are read again when you send. Anyone who has paid by then is left out.</li>
          )}
        </ul>
        {fees && canSms && (
          <Checkbox
            id="sms"
            label="Also send an SMS"
            hint={
              smsTest
                ? "Test mode: written to the test log, not sent. It uses fixed approved words, not your text."
                : "Each SMS costs money. It uses fixed approved words with the amount and date, not your text."
            }
          />
        )}
        <input type="hidden" name="request_id" value={requestId} />
        <input type="hidden" name="kind" value={kind} />
        <input type="hidden" name="title" value={title} />
        <input type="hidden" name="body" value={body} />
        <input type="hidden" name="audience" value={audience} />
        <input type="hidden" name="floor" value={floor} />
        <input type="hidden" name="room" value={room} />
        <input type="hidden" name="residents" value={byId(chosen)} />
        <input
          type="hidden"
          name="again"
          value={byId(chosen.filter((person) => fees && person.remindedAt))}
        />
        {repeat && <input type="hidden" name="repeat" value="on" />}
        <div className="flex flex-col gap-2 sm:flex-row-reverse sm:justify-end">
          <Button type="submit" loading={pending}>
            {repeat ? "Send it again" : hasLink ? "Save and open WhatsApp list" : "Send now"}
          </Button>
          <Button variant="secondary" disabled={pending} onClick={() => setRequestId(null)}>
            Back
          </Button>
        </div>
      </form>
    );
  }

  return (
    <div className="space-y-6">
      <section aria-labelledby="write-heading" className="space-y-4">
        <h2 id="write-heading" className="text-base font-semibold text-slate-900">
          1. {fees ? "Check the words" : "Write it"}
        </h2>
        {!fees && (
          <div
            role="group"
            aria-label="Start from a ready-made text"
            className="flex flex-wrap gap-2"
          >
            {MESSAGE_TEMPLATES.map((template) => (
              <Button
                key={template.label}
                size="sm"
                variant="secondary"
                onClick={() => {
                  setTitle(template.title);
                  setBody(template.body);
                  if (template.audience) choose({ audience: template.audience });
                }}
              >
                {template.label}
              </Button>
            ))}
          </div>
        )}
        <Textarea
          id="body"
          label="Message"
          required
          rows={6}
          maxLength={1000}
          value={body}
          onChange={(event) => {
            setBody(event.target.value);
            // Cleared and written afresh: no longer the ready-made one.
            if (!event.target.value && !fees) setTitle("");
          }}
          hint="Words in { } are filled in for each person."
          error={problem.body}
        />
        <div role="group" aria-label="Add to the message" className="flex flex-wrap gap-2">
          {FIELDS.filter(({ only }) => !only || (only === "fees") === Boolean(fees)).map(
            ({ label, field }) => (
              <Button key={field} size="sm" variant="ghost" onClick={() => insert(field)}>
                + {label}
              </Button>
            ),
          )}
        </div>
      </section>

      <section aria-labelledby="who-heading" className="space-y-4">
        <h2 id="who-heading" className="text-base font-semibold text-slate-900">
          2. {fees ? "Check who gets it" : "Choose who gets it"}
        </h2>
        {!fees && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              id="audience"
              label="Who"
              required
              options={AUDIENCE_OPTIONS}
              value={audience}
              onChange={(event) => choose({ audience: event.target.value as MessageAudience })}
            />
            {audience === "floor" && (
              <Select
                id="floor"
                label="Floor"
                required
                placeholder="Choose a floor"
                options={floors.map((value) => ({
                  value: String(value),
                  label: floorLabel(value),
                }))}
                value={floor}
                onChange={(event) => choose({ floor: event.target.value })}
              />
            )}
            {audience === "room" && (
              <Select
                id="room"
                label="Room"
                required
                placeholder="Choose a room"
                options={rooms.map(([value, number]) => ({ value, label: `Room ${number}` }))}
                value={room}
                onChange={(event) => choose({ room: event.target.value })}
              />
            )}
          </div>
        )}
        {reminded.length > 0 && (
          <Alert tone="warning">
            {peopleCount(reminded.length)} already got a fee message today, so they are not ticked.
            Tick a name only if you want to remind them again.
          </Alert>
        )}
        {!needsChoice &&
          (fits.length === 0 ? (
            <p role="status" className="text-sm text-slate-700">
              Nobody fits that choice right now.
            </p>
          ) : (
            <>
              <p role="status" className="text-sm font-medium text-slate-900">
                {peopleCount(chosen.length)} chosen
              </p>
              {fees || audience === "chosen" ? (
                <PeoplePicker
                  people={fits}
                  ticked={ticked}
                  detail={detail}
                  onTick={(list, on) => {
                    setChanged((current) => ({
                      ...current,
                      ...Object.fromEntries(list.map((person) => [person.id, on])),
                    }));
                    setProblem({});
                  }}
                />
              ) : null}
            </>
          ))}
        {unconfirmed.length > 0 && (
          <div className="rounded-md border border-slate-300 p-3 text-sm text-slate-700">
            <p className="font-medium text-slate-900">
              Not on this list: paid, waiting for you to confirm
            </p>
            <p>
              {unconfirmed
                .map((person) => `${person.fullName} (${formatPaise(person.waiting)})`)
                .join(", ")}
            </p>
            <Link
              href="/fees"
              className="inline-flex min-h-11 items-center font-medium text-brand-700 underline md:min-h-0"
            >
              Open Fees to confirm
            </Link>
          </div>
        )}
      </section>

      {body.trim() && first && !needsChoice && (
        <section aria-labelledby="preview-heading" className="space-y-2">
          <h2 id="preview-heading" className="text-sm font-medium text-slate-700">
            {`How ${first.fullName} reads it`}
          </h2>
          {preview}
        </section>
      )}

      {problem.who && <Alert tone="error">{problem.who}</Alert>}
      <Button className="w-full md:w-auto" onClick={check}>
        Next: check and send
      </Button>
    </div>
  );
}

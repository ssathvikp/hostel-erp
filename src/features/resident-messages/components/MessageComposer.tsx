"use client";

import { useActionState, useState } from "react";

import { Alert, Button, Input, Select, Textarea } from "@/components/ui";
import { initialFormState } from "@/lib/validation/result";

import { createMessage } from "../actions";
import type { AudiencePerson } from "../queries";
import { canGoToEveryone, renderMessage, type MessageAudience } from "../render";
import { MESSAGE_TEMPLATES } from "../templates";

const FIELDS = [
  { label: "Name", field: "{name}" },
  { label: "Room", field: "{room}" },
  { label: "Amount owed", field: "{amount}" },
  { label: "Their page link", field: "{link}" },
  { label: "Hostel name", field: "{hostel}" },
];

const AUDIENCE_OPTIONS: { value: MessageAudience; label: string }[] = [
  { value: "everyone", label: "Everyone with a bed" },
  { value: "floor", label: "One floor" },
  { value: "room", label: "One room" },
  { value: "owing", label: "Those who owe money" },
  { value: "overdue", label: "Those who are overdue" },
];

const floorLabel = (floor: number) => (floor === 0 ? "Ground floor" : `Floor ${floor}`);

/** Write the text and choose who it is for. How to send it comes next. */
export function MessageComposer({
  hostelName,
  people,
  siteUrl,
}: {
  hostelName: string;
  people: readonly AudiencePerson[];
  siteUrl: string;
}) {
  const [state, action, pending] = useActionState(createMessage, initialFormState);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [audience, setAudience] = useState<MessageAudience>("everyone");
  const [floor, setFloor] = useState("");
  const [room, setRoom] = useState("");

  const chosen = people.filter((person) => {
    if (audience === "floor") return String(person.floor) === floor;
    if (audience === "room") return person.roomId === room;
    if (audience === "owing") return person.owed > 0;
    if (audience === "overdue") return person.overdue;
    return true;
  });
  const noPhone = chosen.filter((person) => !person.hasPhone).length;
  const floors = [...new Set(people.map((person) => person.floor))].sort((a, b) => a - b);
  const rooms = [...new Map(people.map((person) => [person.roomId, person.roomNumber]))];
  const waitingForChoice = (audience === "floor" && !floor) || (audience === "room" && !room);
  const first = chosen[0];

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

  return (
    <form key={state.id} action={action} noValidate className="space-y-6">
      {state.formError && <Alert tone="error">{state.formError}</Alert>}
      <section aria-labelledby="write-heading" className="space-y-4">
        <h2 id="write-heading" className="text-base font-semibold text-slate-900">
          1. Write it
        </h2>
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
                if (template.audience) setAudience(template.audience);
              }}
            >
              {template.label}
            </Button>
          ))}
        </div>
        <Input
          id="title"
          label="Title"
          required
          maxLength={80}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          hint="For your own list. Residents do not see it."
          error={state.fieldErrors.title?.[0]}
        />
        <Textarea
          id="body"
          label="Message"
          required
          rows={6}
          maxLength={1000}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          hint="Words in { } are filled in for each person."
          error={state.fieldErrors.body?.[0]}
        />
        <div role="group" aria-label="Add to the message" className="flex flex-wrap gap-2">
          {FIELDS.map(({ label, field }) => (
            <Button key={field} size="sm" variant="ghost" onClick={() => insert(field)}>
              + {label}
            </Button>
          ))}
        </div>
      </section>

      <section aria-labelledby="who-heading" className="space-y-4">
        <h2 id="who-heading" className="text-base font-semibold text-slate-900">
          2. Choose who gets it
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            id="audience"
            label="Who"
            required
            options={AUDIENCE_OPTIONS}
            value={audience}
            onChange={(event) => setAudience(event.target.value as MessageAudience)}
            error={state.fieldErrors.audience?.[0]}
          />
          {audience === "floor" && (
            <Select
              id="floor"
              label="Floor"
              required
              placeholder="Choose a floor"
              options={floors.map((value) => ({ value: String(value), label: floorLabel(value) }))}
              value={floor}
              onChange={(event) => setFloor(event.target.value)}
              error={state.fieldErrors.floor?.[0]}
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
              onChange={(event) => setRoom(event.target.value)}
              error={state.fieldErrors.room?.[0]}
            />
          )}
        </div>
        {!waitingForChoice && (
          <p role="status" className="text-sm text-slate-700">
            {chosen.length === 0
              ? "Nobody fits that choice right now."
              : `${chosen.length} ${chosen.length === 1 ? "person" : "people"}`}
            {noPhone > 0 && `, ${noPhone} without a phone number`}
          </p>
        )}
      </section>

      {body.trim() && first && !waitingForChoice && (
        <section aria-labelledby="preview-heading" className="space-y-2">
          <h2 id="preview-heading" className="text-sm font-medium text-slate-700">
            {canGoToEveryone({ body, audience })
              ? "How it reads"
              : `How ${first.fullName} reads it`}
          </h2>
          <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm break-words whitespace-pre-line text-slate-900">
            {renderMessage(body, hostelName, { ...first, link: `${siteUrl}/home/…` })}
          </p>
        </section>
      )}

      <Button
        type="submit"
        className="w-full md:w-auto"
        loading={pending}
        disabled={!waitingForChoice && chosen.length === 0}
      >
        Next: how to send it
      </Button>
    </form>
  );
}

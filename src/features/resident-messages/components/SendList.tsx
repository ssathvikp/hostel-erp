"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { Alert, Button, buttonClass } from "@/components/ui";
import { cn } from "@/lib/cn";
import { whatsappLink } from "@/lib/whatsapp";

import { markRecipient } from "../actions";
import type { MarkState } from "../schemas";

export interface SendPerson {
  id: string;
  name: string;
  room: string;
  phone: string | null;
  text: string;
  state: "waiting" | "opened" | "skipped";
  openedBy: string | null;
  /** Why this person is passed over unless the sender decides otherwise. */
  passOver: string | null;
  /** Has left, or owes nothing any more: WhatsApp is not offered. */
  closed: boolean;
  /** What the app itself did for them, e.g. "On their page". */
  done: readonly string[];
  /** The app could not reach them, so they come first. */
  first: boolean;
}

const NEXT: Record<MarkState, SendPerson["state"]> = {
  opened: "opened",
  skipped: "skipped",
  undo: "waiting",
};

/** "Opened" is all we know: nobody can tell us whether it was then sent. */
function onWhatsApp(person: SendPerson): string | null {
  if (person.state === "opened") {
    return `✓ Opened in WhatsApp${person.openedBy ? ` by ${person.openedBy}` : ""}`;
  }
  if (person.passOver) return person.passOver;
  if (!person.phone) return "No phone number";
  if (person.state === "skipped") return "Skipped on WhatsApp";
  return person.done.length > 0 ? null : "Waiting";
}

/**
 * Works through a message one person at a time: one tap opens their chat
 * with the text filled in, and coming back shows the next person.
 */
export function SendList({
  messageId,
  title,
  people,
}: {
  messageId: string;
  title: string;
  people: readonly SendPerson[];
}) {
  const [changes, setChanges] = useState<Record<string, SendPerson["state"]>>({});
  const unsaved = useRef(new Map<string, MarkState>());
  const [failed, setFailed] = useState(false);

  const save = useCallback(async () => {
    let ok = true;
    for (const [id, state] of [...unsaved.current]) {
      const saved = await markRecipient(messageId, id, state).catch(() => false);
      if (!saved) ok = false;
      else if (unsaved.current.get(id) === state) unsaved.current.delete(id);
    }
    setFailed(!ok);
  }, [messageId]);

  // Opening WhatsApp puts this page in the background, where a phone may
  // drop the request: send what was not saved again on coming back.
  useEffect(() => {
    const retry = () => {
      if (document.visibilityState === "visible" && unsaved.current.size > 0) void save();
    };
    document.addEventListener("visibilitychange", retry);
    return () => document.removeEventListener("visibilitychange", retry);
  }, [save]);

  const mark = (id: string, state: MarkState) => {
    unsaved.current.set(id, state);
    // After the tap has opened the link: changing the page first would
    // change which chat it opens.
    setTimeout(() => {
      setChanges((current) => ({ ...current, [id]: NEXT[state] }));
      void save();
    }, 0);
  };

  const list = people.map((person) => ({ ...person, state: changes[person.id] ?? person.state }));
  const sendable = list.filter(
    (person) => person.phone && (!person.passOver || person.state === "opened"),
  );
  const done = sendable.filter((person) => person.state !== "waiting").length;
  const waiting = sendable.filter((person) => person.state === "waiting");
  const next = waiting.find((person) => person.first) ?? waiting[0];
  const percent = sendable.length === 0 ? 0 : Math.round((done / sendable.length) * 100);

  return (
    <div className="space-y-4">
      {failed && (
        <Alert tone="warning">
          The last step was not saved. Check your connection.{" "}
          <button type="button" className="font-medium underline" onClick={() => void save()}>
            Try again
          </button>
        </Alert>
      )}
      <div className="space-y-4 panel p-5">
        <div className="space-y-2">
          <p role="status" className="flex justify-between text-sm font-medium text-slate-900">
            <span>Opened or skipped</span>
            <span>
              {done} of {sendable.length}
            </span>
          </p>
          <div
            role="progressbar"
            aria-label={title}
            aria-valuenow={percent}
            className="h-2 overflow-hidden rounded-full bg-slate-100"
          >
            <div className="h-full bg-brand-600" style={{ width: `${percent}%` }} />
          </div>
        </div>
        {next ? (
          <>
            <p className="text-slate-900">
              Next: <span className="font-semibold">{next.name}</span>
              {next.room && `, room ${next.room}`}
            </p>
            <a
              key={next.id}
              href={whatsappLink(next.text, next.phone!)}
              target="_blank"
              rel="noreferrer"
              onClick={() => mark(next.id, "opened")}
              className={buttonClass({ className: "w-full" })}
            >
              Open WhatsApp
            </a>
            <Button
              variant="secondary"
              className="w-full"
              onClick={() => mark(next.id, "skipped")}
              aria-label={`Skip ${next.name}`}
            >
              Skip
            </Button>
          </>
        ) : (
          <p className="text-sm text-slate-700">
            {sendable.length === 0 ? "Nobody here can be sent this." : "That is everyone."}
          </p>
        )}
      </div>

      <ul className="divide-y divide-slate-100 panel">
        {list.map((person) => (
          <li key={person.id} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
            <span className="min-w-0">
              <span className="block font-medium break-words text-slate-900">
                {person.name}
                {person.room && `, ${person.room}`}
              </span>
              <span
                className={cn(
                  "text-xs",
                  person.state === "opened" ? "text-slate-900" : "text-slate-600",
                )}
              >
                {[...person.done, onWhatsApp(person)].filter(Boolean).join(" · ")}
              </span>
            </span>
            {person.phone && !person.closed && (
              <span className="flex shrink-0 gap-1">
                {person.state !== "waiting" && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => mark(person.id, "undo")}
                    aria-label={`Undo ${person.name}`}
                  >
                    Undo
                  </Button>
                )}
                {(person.state !== "waiting" || person.passOver) && (
                  <a
                    href={whatsappLink(person.text, person.phone)}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => mark(person.id, "opened")}
                    aria-label={`Open WhatsApp for ${person.name}`}
                    className={buttonClass({ variant: "secondary", size: "sm" })}
                  >
                    Open
                  </a>
                )}
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

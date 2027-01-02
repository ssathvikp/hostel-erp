"use client";

import { useState, type ReactNode } from "react";

import { Button, Input } from "@/components/ui";

import type { AudiencePerson } from "../queries";

/** Few enough to read through without searching. */
const SEARCH_FROM = 9;

/** People with a tick box each, and a search when there are many. */
export function PeoplePicker({
  people,
  ticked,
  onTick,
  detail,
}: {
  people: readonly AudiencePerson[];
  ticked: (person: AudiencePerson) => boolean;
  onTick: (people: readonly AudiencePerson[], on: boolean) => void;
  detail: (person: AudiencePerson) => ReactNode;
}) {
  const [search, setSearch] = useState("");
  const wanted = search.trim().toLowerCase();
  const shown = wanted
    ? people.filter((person) =>
        `${person.fullName} ${person.roomNumber}`.toLowerCase().includes(wanted),
      )
    : people;
  const allOn = shown.length > 0 && shown.every(ticked);

  return (
    <div className="space-y-3">
      {people.length >= SEARCH_FROM && (
        <Input
          id="find-person"
          name=""
          type="search"
          label="Find a name or room"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          // Enter must not send the form.
          onKeyDown={(event) => event.key === "Enter" && event.preventDefault()}
        />
      )}
      {shown.length > 1 && (
        <Button size="sm" variant="secondary" onClick={() => onTick(shown, !allOn)}>
          {allOn ? "Untick all" : "Tick all"}
        </Button>
      )}
      {shown.length === 0 ? (
        <p className="text-sm text-slate-600">Nobody with that name or room.</p>
      ) : (
        <ul className="max-h-96 divide-y divide-slate-200 overflow-y-auto rounded-md border border-slate-300">
          {shown.map((person) => (
            <li key={person.id}>
              <label className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={ticked(person)}
                  onChange={(event) => onTick([person], event.target.checked)}
                  className="size-5 shrink-0 accent-brand-600"
                />
                <span className="min-w-0">
                  <span className="block font-medium break-words text-slate-900">
                    {person.fullName}, room {person.roomNumber}
                  </span>
                  {detail(person)}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

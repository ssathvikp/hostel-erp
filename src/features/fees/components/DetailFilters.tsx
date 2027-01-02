"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";

import { Select, Spinner, type SelectOption } from "@/components/ui";

const STATUS_OPTIONS: readonly SelectOption[] = [
  { value: "pending", label: "Pending" },
  { value: "paid", label: "Paid" },
];

/** Floor, room and payment status. The choice lives in the URL, so it survives a reload. */
export function DetailFilters({
  floors,
  rooms,
}: {
  floors: readonly SelectOption[];
  /** Those on the chosen floor, or all of them. */
  rooms: readonly SelectOption[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();

  function update(name: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    // A room belongs to one floor.
    if (name === "floor") next.delete("room");
    next.delete("page");
    startTransition(() => router.replace(`${pathname}?${next}`, { scroll: false }));
  }

  return (
    <div
      role="search"
      aria-label="Detailed info"
      aria-busy={pending}
      className="grid gap-3 panel p-3 sm:grid-cols-3 md:p-4"
    >
      <Select
        id="fee-floor"
        label="Floor"
        placeholder="All"
        options={floors}
        value={params.get("floor") ?? ""}
        onChange={(event) => update("floor", event.target.value)}
      />
      <Select
        id="fee-room"
        label="Room"
        placeholder="All"
        options={rooms}
        value={params.get("room") ?? ""}
        onChange={(event) => update("room", event.target.value)}
      />
      <Select
        id="fee-status"
        label="Payment status"
        placeholder="All"
        options={STATUS_OPTIONS}
        value={params.get("status") ?? ""}
        onChange={(event) => update("status", event.target.value)}
      />
      {pending && (
        <span role="status" className="flex items-center gap-2 text-sm text-slate-600">
          <Spinner className="size-4" />
          Updating
        </span>
      )}
    </div>
  );
}

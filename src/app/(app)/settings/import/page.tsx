import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/shell/PageHeader";
import { ImportForm } from "@/features/import/components/ImportForm";
import { MAX_IMPORT_ROWS, RESIDENT_COLUMNS, ROOM_COLUMNS } from "@/features/import/rows";
import { toCsv } from "@/lib/csv";
import { requireActiveHostel } from "@/lib/hostels/active";

export const metadata: Metadata = { title: "Import" };

const ROOM_TEMPLATE = toCsv([ROOM_COLUMNS, ["101", "1", "2"]]);
const RESIDENT_TEMPLATE = toCsv([
  RESIDENT_COLUMNS,
  [
    "Example Resident",
    "9876543210",
    "female",
    "15/08/2003",
    "aadhaar",
    "1234 5678 9012",
    "12 Example Street, Pune",
    "01/06/2026",
    "101",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
  ],
]);

const card = "rounded-lg border border-slate-200 bg-white p-5 shadow-xs sm:p-6";

/** Moving in from a spreadsheet: rooms first, then residents. Owner only. */
export default async function ImportPage() {
  const { user, hostel } = await requireActiveHostel();
  if (user.role !== "owner") notFound();

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader
        title="Import"
        description={`Bring your rooms and residents into ${hostel.name} from a spreadsheet, up to ${MAX_IMPORT_ROWS} rows at a time. If any line has a mistake, nothing is saved.`}
      />
      <section aria-labelledby="import-rooms-heading" className={card}>
        <h2 id="import-rooms-heading" className="text-base font-semibold text-slate-900">
          1. Rooms
        </h2>
        <p className="mt-1 mb-4 text-sm text-slate-600">
          One line per room: its number, floor (0 is the ground floor) and how many beds it has. The
          beds are made for you.
        </p>
        <ImportForm kind="rooms" template={ROOM_TEMPLATE} />
      </section>
      <section aria-labelledby="import-residents-heading" className={card}>
        <h2 id="import-residents-heading" className="text-base font-semibold text-slate-900">
          2. Residents
        </h2>
        <div className="mt-1 mb-4 space-y-2 text-sm text-slate-600">
          <p>
            One line per person. Dates can be 15/08/2003 or 2003-08-15. The first eight columns must
            be filled in; the rest can be empty.
          </p>
          <p>
            With a room number, the person gets that bed, or the first free one, from their joining
            date. Fill in rent only if they pay a different amount from the room&apos;s usual rent.
            Admission fees and deposits are not charged again for imported residents.
          </p>
          <p>Only the last four characters of an ID number are kept.</p>
        </div>
        <ImportForm kind="residents" template={RESIDENT_TEMPLATE} />
      </section>
    </div>
  );
}

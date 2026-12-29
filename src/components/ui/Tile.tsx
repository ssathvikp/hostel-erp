/** One headline number with its label: a cell of a `figures` row. */
export function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="p-3 md:p-4">
      <p className="text-sm text-slate-600">{label}</p>
      <p className="mt-0.5 text-xl font-semibold text-slate-900 tabular-nums md:text-2xl">
        {value}
      </p>
      {note && <p className="text-xs text-slate-500">{note}</p>}
    </div>
  );
}

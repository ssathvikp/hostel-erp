import type { HTMLAttributes, TdHTMLAttributes, ThHTMLAttributes } from "react";

import { cn } from "@/lib/cn";

import { focusRing } from "./styles";

interface TableProps extends HTMLAttributes<HTMLTableElement> {
  /** Visually hidden caption describing the table for screen readers. */
  caption?: string;
  /**
   * On a phone each row becomes a card, its cells labelled by `Td`'s `label`
   * (globals.css). Off for tables of two or three columns, which fit as they are.
   */
  stack?: boolean;
  /** Up to four short values on one line of the phone card, for long lists such as rooms. */
  dense?: boolean;
}

/**
 * Data table. On phones rows become cards; anything still too wide scrolls
 * inside the wrapper, never the page. The wrapper is focusable and named
 * after the caption, so keyboard users can scroll it with the arrow keys.
 *
 * Roles are written out because browsers drop a table's meaning for screen
 * readers once its display changes.
 */
export function Table({ caption, className, stack = true, dense, children, ...props }: TableProps) {
  return (
    // relative: absolutely positioned content (sr-only labels) stays inside the
    // scroll area instead of widening the page.
    <div
      role={caption ? "region" : undefined}
      aria-label={caption}
      tabIndex={0}
      className={cn(
        stack && "table-cards",
        dense && "table-dense",
        "relative overflow-x-auto panel",
        focusRing,
      )}
    >
      <table
        role="table"
        className={cn("min-w-full divide-y divide-slate-200 text-sm", className)}
        {...props}
      >
        {caption && <caption className="sr-only">{caption}</caption>}
        {children}
      </table>
    </div>
  );
}

export function THead({ className, ...props }: HTMLAttributes<HTMLTableSectionElement>) {
  return <thead role="rowgroup" className={cn("bg-slate-50", className)} {...props} />;
}

/** Colour and wrapping are set here, not on each cell, so a cell or row can change them. */
export function TBody({ className, ...props }: HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <tbody
      role="rowgroup"
      className={cn("divide-y divide-slate-100 whitespace-nowrap text-slate-800", className)}
      {...props}
    />
  );
}

export function Tr({ className, ...props }: HTMLAttributes<HTMLTableRowElement>) {
  return <tr role="row" className={cn("hover:bg-slate-50", className)} {...props} />;
}

export function Th({ className, scope = "col", ...props }: ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      scope={scope}
      role={scope === "row" ? "rowheader" : "columnheader"}
      className={cn(
        "px-4 py-2.5 text-left text-xs font-semibold whitespace-nowrap text-slate-600",
        className,
      )}
      {...props}
    />
  );
}

export interface TdProps extends TdHTMLAttributes<HTMLTableCellElement> {
  /** The column's name, shown above the value when the row is a card. */
  label?: string;
  /**
   * How the cell behaves in a phone card: `title` heads the card (its link
   * covers the whole card), `badge` sits at the top right, `wide` takes a full line, `actions` holds the buttons at its foot, and `hide`
   * leaves out what the linked page repeats.
   */
  phone?: "title" | "badge" | "wide" | "actions" | "hide";
}

export function Td({ className, label, phone, ...props }: TdProps) {
  return (
    <td
      role="cell"
      data-label={label}
      data-phone={phone}
      className={cn("px-4 py-3", className)}
      {...props}
    />
  );
}

import { cn } from "@/lib/cn";

import { focusRing } from "./styles";

/** A phone number to tap and call; a dash when there is none, as for an erased resident. */
export function PhoneLink({ phone, className }: { phone: string | null; className?: string }) {
  if (!phone) return <span className={className}>—</span>;
  return (
    <a
      href={`tel:+91${phone}`}
      className={cn(
        // On a phone the area to tap is taller than the number.
        "relative rounded max-md:after:absolute max-md:after:inset-x-0 max-md:after:-top-1.5 max-md:after:-bottom-4.5 hover:underline",
        focusRing,
        className ?? "text-brand-700",
      )}
    >
      {phone}
    </a>
  );
}

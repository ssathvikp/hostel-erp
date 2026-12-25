import { cn } from "@/lib/cn";

import { focusRing } from "./styles";

/** A phone number to tap and call; a dash when there is none, as for an erased resident. */
export function PhoneLink({ phone, className }: { phone: string | null; className?: string }) {
  if (!phone) return <span className={className}>—</span>;
  return (
    <a
      href={`tel:+91${phone}`}
      className={cn("rounded hover:underline", focusRing, className ?? "text-brand-700")}
    >
      {phone}
    </a>
  );
}

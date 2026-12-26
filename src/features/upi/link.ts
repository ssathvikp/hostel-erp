/** The UPI payment link (NPCI's deep link format) that opens any UPI app. */

/** Paise as rupees with exactly two decimals, without floating point. */
export function upiAmount(paise: number): string {
  return `${Math.floor(paise / 100)}.${String(paise % 100).padStart(2, "0")}`;
}

/** Letters, digits and spaces only: other characters make some apps refuse. */
export function upiNote(text: string): string {
  return text
    .replace(/[^A-Za-z0-9 ]+/g, " ")
    .replace(/ +/g, " ")
    .trim()
    .slice(0, 50)
    .trim();
}

/**
 * No merchant fields (mc, tr, mode, sign): they belong to registered
 * merchants, and wrong values get a payment refused.
 */
export function upiLink({
  vpa,
  name,
  amountPaise,
  note,
}: {
  vpa: string;
  name: string;
  amountPaise: number;
  note: string;
}): string {
  // encodeURIComponent, not URLSearchParams: some apps show its "+" as it is.
  const fields = [
    ["pa", vpa],
    ["pn", name],
    ["am", upiAmount(amountPaise)],
    ["cu", "INR"],
    ["tn", upiNote(note)],
  ];
  return `upi://pay?${fields.map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join("&")}`;
}

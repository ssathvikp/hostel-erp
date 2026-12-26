/**
 * A link that opens WhatsApp with a message filled in, for a person to send
 * by hand: to `phone` (10 digits), or to a chat or group they choose.
 */
export function whatsappLink(text: string, phone?: string): string {
  return `https://wa.me/${phone ? `91${phone}` : ""}?text=${encodeURIComponent(text)}`;
}

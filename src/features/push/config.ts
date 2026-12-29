import "server-only";

import { siteUrl } from "@/lib/payments/config";

/**
 * The key pair that signs notifications. The project makes its own
 * (docs/notifications.md); without it the feature stays hidden.
 */
export function pushKeys(): { publicKey: string; privateKey: string; subject: string } | null {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return null;
  // Who a push service can contact about this sender. It must be https.
  const subject = process.env.VAPID_SUBJECT || siteUrl().replace(/^http:/, "https:");
  return { publicKey, privateKey, subject };
}

/** For the browser. Null hides the switch. */
export const pushPublicKey = () => pushKeys()?.publicKey ?? null;

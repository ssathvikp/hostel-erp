import { APP_MANIFEST } from "@/lib/manifest";

export const dynamic = "force-static";

/** A route, not `manifest.ts`: that file would win over a resident's own manifest. */
export const GET = () =>
  Response.json(APP_MANIFEST, { headers: { "Content-Type": "application/manifest+json" } });

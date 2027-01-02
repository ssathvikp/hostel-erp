import { APP_MANIFEST } from "@/lib/manifest";

/** Kept on the Home Screen, it opens their page, or the sign-in once that has ended. */
export function GET() {
  const { display, background_color, theme_color, icons } = APP_MANIFEST;
  return Response.json(
    {
      name: "My hostel",
      short_name: "My hostel",
      description: "Rent, food, notices and complaints for your stay.",
      id: "/resident",
      start_url: "/resident",
      scope: "/",
      display,
      background_color,
      theme_color,
      icons,
    },
    { headers: { "Content-Type": "application/manifest+json" } },
  );
}

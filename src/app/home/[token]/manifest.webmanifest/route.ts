import { isResidentToken } from "@/features/resident-complaints/tokens";
import { APP_MANIFEST } from "@/lib/manifest";

/**
 * So that a resident who adds their page to the Home Screen gets their page
 * back, not the hostel's sign-in. It says nothing about whose page it is.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!isResidentToken(token)) return new Response("Not found", { status: 404 });
  const { display, background_color, theme_color, icons } = APP_MANIFEST;
  return Response.json(
    {
      name: "My hostel",
      short_name: "My hostel",
      description: "Rent, food, notices and complaints for your stay.",
      id: `/home/${token}`,
      start_url: `/home/${token}`,
      scope: `/home/${token}`,
      display,
      background_color,
      theme_color,
      icons,
    },
    {
      headers: {
        "Content-Type": "application/manifest+json",
        "Cache-Control": "private, no-store",
      },
    },
  );
}

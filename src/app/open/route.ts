import { NextResponse, type NextRequest } from "next/server";

import { MEMBER_NOTIFICATIONS } from "@/features/push/messages";
import { DEFAULT_SIGNED_IN_PATH } from "@/lib/auth/redirect";
import { getHostelContext } from "@/lib/hostels/active";
import { ACTIVE_HOSTEL_COOKIE, ACTIVE_HOSTEL_COOKIE_OPTIONS } from "@/lib/hostels/cookie";

const PATHS: ReadonlySet<string> = new Set(
  Object.values(MEMBER_NOTIFICATIONS).map(({ path }) => path),
);

/**
 * Where a notification to an owner or staff leads: the page it is about, in
 * the hostel it is about, for someone who runs several. Only a hostel they
 * belong to is opened, and only pages that notifications use.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const to = searchParams.get("to") ?? "";
  const { hostels } = await getHostelContext();
  const hostel = hostels.find(({ id }) => id === searchParams.get("hostel"));
  const path = hostel && PATHS.has(to) ? to : DEFAULT_SIGNED_IN_PATH;
  // A relative address: behind a proxy the request's own host can be wrong.
  const response = new NextResponse(null, { status: 303, headers: { Location: path } });
  if (hostel) response.cookies.set(ACTIVE_HOSTEL_COOKIE, hostel.id, ACTIVE_HOSTEL_COOKIE_OPTIONS);
  return response;
}

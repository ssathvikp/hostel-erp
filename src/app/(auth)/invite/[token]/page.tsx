import type { Metadata } from "next";

import { AuthHeading } from "@/features/auth/components/AuthHeading";
import { InviteForm } from "@/features/staff/components/InviteForm";
import { getInvitation } from "@/features/staff/queries";

export const metadata: Metadata = {
  title: "Join a hostel",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export const dynamic = "force-dynamic";

/** Where a staff invitation link leads (EP-12). */
export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invitation = await getInvitation(token);
  if (!invitation) {
    return (
      <AuthHeading title="This invitation no longer works">
        It may have been used, cancelled or be more than a week old. Ask the hostel owner for a new
        one.
      </AuthHeading>
    );
  }
  return (
    <>
      <AuthHeading title={`Join ${invitation.hostel_name}`}>
        Hello {invitation.full_name}. Choose a password to start working in {invitation.hostel_name}
        .
      </AuthHeading>
      <InviteForm token={token} email={invitation.email} />
    </>
  );
}

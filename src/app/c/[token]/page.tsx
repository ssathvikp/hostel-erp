import type { Metadata } from "next";

import { Alert } from "@/components/ui";
import { ResidentComplaintList } from "@/features/resident-complaints/components/ResidentComplaintList";
import { getResidentStatus } from "@/features/resident-complaints/queries";

export const metadata: Metadata = {
  title: "Your complaints",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export const dynamic = "force-dynamic";

/**
 * A resident's own complaints from the link texted to them (E15-T4): where
 * each one has got to, and for one marked fixed, whether it really is.
 */
export default async function ResidentStatusPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ raised?: string; photos?: string }>;
}) {
  const { token } = await params;
  const { raised, photos } = await searchParams;
  const status = await getResidentStatus(token);

  return (
    <main className="mx-auto min-h-dvh max-w-md bg-slate-50 px-4 py-6">
      {!status ? (
        <div className="rounded-lg border border-slate-200 bg-white p-5 text-center">
          <h1 className="text-lg font-semibold text-slate-900">This link no longer works</h1>
          <p className="mt-2 text-sm text-slate-600">
            Scan the code in your room to report a problem, or ask the hostel office.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div>
            <p className="text-sm text-slate-500">{status.hostel_name}</p>
            <h1 className="text-xl font-semibold text-slate-900">
              {status.resident_name}&apos;s complaints
            </h1>
          </div>
          {raised && /^\d+$/.test(raised) && (
            <p
              role="status"
              className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800"
            >
              Complaint #{raised} is reported. We have sent this link to your phone so you can
              follow it.
            </p>
          )}
          {photos === "lost" && (
            <Alert tone="warning">
              A photo could not be saved, but your complaint was. Show the photo to the person who
              comes to fix it.
            </Alert>
          )}
          <ResidentComplaintList complaints={status.complaints} token={token} via="status" />
        </div>
      )}
    </main>
  );
}

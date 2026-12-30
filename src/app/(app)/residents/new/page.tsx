import type { Metadata } from "next";

import { PageHeader } from "@/components/shell/PageHeader";
import { getEnquiryStart } from "@/features/enquiries/queries";
import { ResidentForm } from "@/features/residents/components/ResidentForm";
import { requireActiveHostel } from "@/lib/hostels/active";
import { createClient } from "@/lib/supabase/server";
import { uuid } from "@/lib/validation";

export const metadata: Metadata = { title: "Register resident" };

/** Resident registration (E5-T2). Owners and staff. */
export default async function NewResidentPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { hostel } = await requireActiveHostel();
  const enquiryId = uuid("Enquiry").safeParse((await searchParams).enquiry);
  const start = enquiryId.success
    ? await getEnquiryStart(await createClient(), hostel.id, enquiryId.data)
    : null;

  return (
    <div className="max-w-3xl">
      <PageHeader title="Register resident" description={`New resident at ${hostel.name}.`} />
      <div className="panel p-6 sm:p-8">
        <ResidentForm
          start={
            start
              ? {
                  full_name: start.full_name,
                  phone: start.phone,
                  joining_date: start.move_in_on ?? undefined,
                }
              : undefined
          }
        />
      </div>
    </div>
  );
}

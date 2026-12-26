import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/shell/PageHeader";
import { Badge, EmptyState, Table, TBody, Td, Th, THead, Tr, PhoneLink } from "@/components/ui";
import {
  CancelInvitationButton,
  InviteStaffForm,
  StaffAccessControls,
  StaffRecordDialog,
} from "@/features/staff/components/StaffForms";
import { STAFF_JOB_LABELS } from "@/features/staff/options";
import { getStaff } from "@/features/staff/queries";
import { requireActiveHostel } from "@/lib/hostels/active";
import { formatPaise } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { todayIst } from "@/lib/validation";

export const metadata: Metadata = { title: "Staff" };

const day = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });
const at = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });

const card = "space-y-4 rounded-lg border border-slate-200 bg-white p-5 shadow-xs sm:p-6";

/** Who can sign in to this hostel, and who is on its payroll (EP-12). Owner only. */
export default async function StaffPage() {
  const { user, hostel, context } = await requireActiveHostel();
  if (user.role !== "owner") notFound();
  const supabase = await createClient();
  const { accounts, invitations, records } = await getStaff(supabase, hostel.id);
  const otherHostels = context.hostels.filter((other) => other.id !== hostel.id);
  const today = todayIst();

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader title="Staff" description={`People who work at ${hostel.name}.`} />

      <section aria-labelledby="sign-ins" className={card}>
        <div>
          <h2 id="sign-ins" className="text-base font-semibold text-slate-900">
            Sign-ins
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Staff run the hostel day to day: residents, beds, payments, complaints and expenses.
            They cannot change rates, void money, see pay or billing, or see your other hostels.
          </p>
        </div>
        {accounts.length === 0 ? (
          <p className="text-sm text-slate-600">Nobody but you can sign in yet.</p>
        ) : (
          <Table caption="Staff sign-ins">
            <THead>
              <tr>
                <Th>Name</Th>
                <Th>Mobile</Th>
                <Th>Access</Th>
                <Th>
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </THead>
            <TBody>
              {accounts.map((account) => (
                <Tr key={account.id}>
                  <Td phone="title" className="font-medium">
                    {account.name}
                  </Td>
                  <Td label="Mobile">{account.phone ?? "—"}</Td>
                  <Td label="Access">
                    <Badge tone={account.active ? "success" : "neutral"}>
                      {account.active ? "On" : "Off"}
                    </Badge>
                  </Td>
                  <Td phone="actions">
                    <StaffAccessControls account={account} otherHostels={otherHostels} />
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        )}
        {invitations.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-900">Waiting to join</h3>
            <ul className="divide-y divide-slate-100 text-sm">
              {invitations.map((invitation) => (
                <li key={invitation.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0 break-words">
                    <span className="font-medium">{invitation.name}</span> ({invitation.email}){" "}
                    <span className="text-slate-500">
                      {invitation.expired ? "expired" : "until"}{" "}
                      {at.format(new Date(invitation.expiresAt))}
                    </span>
                  </span>
                  <CancelInvitationButton id={invitation.id} name={invitation.name} />
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="border-t border-slate-200 pt-5">
          <h3 className="mb-3 text-sm font-semibold text-slate-900">Invite someone</h3>
          <InviteStaffForm hostelName={hostel.name} />
        </div>
      </section>

      <section aria-labelledby="records" className={card}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="records" className="text-base font-semibold text-slate-900">
              Staff records
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Everyone you pay, whether or not they sign in. Record a salary payment under Expenses.
            </p>
            {records.length > 0 && (
              <Link
                href="/staff-attendance/month"
                className="mt-1 inline-flex min-h-11 items-center text-sm font-medium text-brand-700 hover:underline md:min-h-0"
              >
                See this month&apos;s attendance →
              </Link>
            )}
          </div>
          <StaffRecordDialog today={today} />
        </div>
        {records.length === 0 ? (
          <EmptyState title="No staff records yet" />
        ) : (
          <Table caption="Staff records">
            <THead>
              <tr>
                <Th>Name</Th>
                <Th>Job</Th>
                <Th className="text-right">Monthly salary</Th>
                <Th>Worked</Th>
                <Th>
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </THead>
            <TBody>
              {records.map((record) => (
                <Tr key={record.id}>
                  <Td phone="title">
                    <span className="font-medium">{record.fullName}</span>
                    {record.phone && (
                      <PhoneLink
                        phone={record.phone}
                        className="block w-fit text-sm text-slate-600 md:text-xs"
                      />
                    )}
                  </Td>
                  <Td label="Job">{STAFF_JOB_LABELS[record.job]}</Td>
                  <Td label="Monthly salary" className="text-right tabular-nums">
                    {record.monthlySalary ? formatPaise(record.monthlySalary) : "—"}
                  </Td>
                  <Td label="Worked">
                    {day.format(new Date(record.joinedOn))} to{" "}
                    {record.leftOn ? day.format(new Date(record.leftOn)) : "now"}
                  </Td>
                  <Td phone="actions" className="text-right">
                    <StaffRecordDialog record={record} today={today} />
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        )}
      </section>
    </div>
  );
}

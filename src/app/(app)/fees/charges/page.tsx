import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { PageHeader } from "@/components/shell/PageHeader";
import { Pager, Table, TBody, Td, Th, THead, Tr } from "@/components/ui";
import { EndDiscountForm } from "@/features/fees/components/ChargeForms";
import { BillAgainButton } from "@/features/fees/components/FeeHeadForms";
import { VoidDialog } from "@/features/fees/components/VoidDialog";
import { CHARGE_PAGE_SIZE, getBillExceptions, getWaitingCharges } from "@/features/fees/queries";
import { cn } from "@/lib/cn";
import { requireActiveHostel } from "@/lib/hostels/active";
import { formatMonth, formatPaise } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Extra charges" };

const day = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });
const textLink = "font-medium text-brand-700 hover:underline";

/**
 * What the next bills will add besides rent and the monthly charges, and whose
 * bills are less than usual, so the owner can undo any of it before billing.
 */
export default async function ExtraChargesPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  const { user, hostel } = await requireActiveHostel();
  const pageParam = Number((await searchParams).page);
  const page = Number.isInteger(pageParam) && pageParam > 1 ? pageParam : 1;
  const supabase = await createClient();
  const [waiting, { discounts, excused }] = await Promise.all([
    getWaitingCharges(supabase, hostel.id, page),
    getBillExceptions(supabase, hostel.id),
  ]);
  if (!waiting) redirect("/fees/charges");
  const isOwner = user.role === "owner";

  return (
    <div className="max-w-4xl space-y-8">
      <PageHeader
        back={{ href: "/settings/fees#bill", label: "Fee settings" }}
        title="Extra charges"
        description="Added to the next bill, besides rent and the monthly charges. Void one to leave it out."
      />

      {waiting.total === 0 ? (
        <p className="panel p-4 font-medium text-slate-900">Nothing extra is waiting.</p>
      ) : (
        <div>
          <Table caption="Charges for the next bill">
            <THead>
              <tr>
                <Th>Resident</Th>
                <Th>Charge</Th>
                <Th>Date</Th>
                <Th className="text-right">Amount</Th>
                {isOwner && (
                  <Th>
                    <span className="sr-only">Actions</span>
                  </Th>
                )}
              </tr>
            </THead>
            <TBody>
              {waiting.rows.map((charge) => (
                <Tr key={charge.id}>
                  <Td phone="title">
                    <Link href={`/residents/${charge.residentId}`} className={textLink}>
                      {charge.residentName}
                    </Link>
                  </Td>
                  <Td label="Charge" className="whitespace-normal">
                    {charge.description}
                  </Td>
                  <Td label="Date">{day.format(new Date(charge.chargeDate))}</Td>
                  <Td label="Amount" className="text-right tabular-nums">
                    {formatPaise(charge.amount)}
                  </Td>
                  {isOwner && (
                    <Td phone="actions" className="text-right">
                      <VoidDialog
                        kind="charge"
                        id={charge.id}
                        subject={`${charge.kind === "late_fee" ? "late fee" : "charge"} of ${formatPaise(charge.amount)} for ${charge.residentName}`}
                      />
                    </Td>
                  )}
                </Tr>
              ))}
            </TBody>
          </Table>
          <Pager
            page={page}
            pageSize={CHARGE_PAGE_SIZE}
            total={waiting.total}
            href={(target) => (target > 1 ? `/fees/charges?page=${target}` : "/fees/charges")}
          />
        </div>
      )}

      {discounts.length > 0 && (
        <section aria-labelledby="discounts-heading" className="space-y-3">
          <h2 id="discounts-heading" className="text-lg font-semibold text-slate-900">
            Discounts
          </h2>
          <ul className="divide-y divide-slate-200 panel px-4 text-sm text-slate-700">
            {discounts.map((discount) => {
              const size =
                discount.percent !== null
                  ? `${discount.percent}%`
                  : formatPaise(discount.amount ?? 0);
              const label = `${size} off ${discount.target.toLowerCase()}`;
              return (
                <li key={discount.id} className="space-y-3 py-4">
                  <p>
                    <Link
                      href={`/residents/${discount.residentId}`}
                      className={cn("tap", textLink)}
                    >
                      {discount.residentName}
                    </Link>
                    : {label} from {formatMonth(discount.fromMonth)}
                    {discount.toMonth && ` until ${formatMonth(discount.toMonth)}`}
                    <span className="block text-slate-600">{discount.reason}</span>
                  </p>
                  {isOwner && !discount.toMonth && (
                    <EndDiscountForm
                      discountId={discount.id}
                      residentId={discount.residentId}
                      label={label}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {excused.length > 0 && (
        <section aria-labelledby="excused-heading" className="space-y-3">
          <h2 id="excused-heading" className="text-lg font-semibold text-slate-900">
            Excused
          </h2>
          <ul className="divide-y divide-slate-200 panel px-4 text-sm text-slate-700">
            {excused.map(({ resident, head }) => (
              <li
                key={`${resident.id}:${head.id}`}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <span className="min-w-0">
                  <Link href={`/residents/${resident.id}`} className={cn("tap", textLink)}>
                    {resident.name}
                  </Link>{" "}
                  is not billed for {head.name}
                </span>
                {isOwner && <BillAgainButton resident={resident} head={head} />}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

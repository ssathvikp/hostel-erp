import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/shell/PageHeader";
import { Alert, Badge } from "@/components/ui";
import {
  ConnectGatewayForm,
  DisconnectGateway,
  GatewayToggle,
} from "@/features/online-payments/components/OnlinePaymentForms";
import { getGatewayAccount } from "@/features/online-payments/queries";
import { UpiAccountForm } from "@/features/upi/components/UpiAccountForm";
import { upiLink } from "@/features/upi/link";
import { getUpiAccount, getUpiChanges } from "@/features/upi/queries";
import { requireActiveHostel } from "@/lib/hostels/active";
import { canStoreGatewayKeys, siteUrl } from "@/lib/payments/config";
import { qrSvg } from "@/lib/qr";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Online payments" };

const day = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });

const EVENTS = ["payment_link.paid", "payment.failed", "refund.processed", "settlement.processed"];

/**
 * The hostel's own Razorpay account for rent (E13-T10). Rent goes straight
 * to the owner's account; Hostel ERP only records it.
 */
export default async function OnlinePaymentsPage() {
  const { user, hostel } = await requireActiveHostel();
  const supabase = await createClient();
  const [account, upi, changes] = await Promise.all([
    getGatewayAccount(supabase, hostel.id),
    getUpiAccount(supabase, hostel.id),
    getUpiChanges(supabase, hostel.id),
  ]);
  const testCode =
    upi &&
    (await qrSvg(
      upiLink({ vpa: upi.vpa, name: upi.payeeName, amountPaise: 100, note: "Test payment" }),
      { label: "QR code to pay 1 rupee to this UPI ID" },
    ));
  const isOwner = user.role === "owner";
  const webhookUrl = account ? `${siteUrl()}/api/webhooks/payments/${account.webhookToken}` : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Online payments"
        description={`How residents of ${hostel.name} pay rent online, straight to your own account.`}
      />

      <section
        aria-labelledby="upi-heading"
        className="space-y-4 rounded-lg border border-slate-200 bg-white p-4 md:p-5"
      >
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="upi-heading" className="text-base font-semibold text-slate-900">
              UPI to your own account
            </h2>
            {upi && (
              <Badge tone={upi.enabled ? "success" : "neutral"}>{upi.enabled ? "On" : "Off"}</Badge>
            )}
          </div>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            No fee is taken. Residents pay your UPI ID from their own page and send the reference
            and a screenshot. You check your bank and confirm each one under{" "}
            <Link href="/fees/upi" className="font-medium text-brand-700 hover:underline">
              UPI payments
            </Link>
            .
          </p>
        </div>
        {!isOwner && (
          <p className="text-sm text-slate-700">
            {upi ? (
              <>
                {upi.payeeName}, <span className="font-mono">{upi.vpa}</span>. Only the owner can
                change it.
              </>
            ) : (
              "Not set up. Only the owner can add the UPI ID."
            )}
          </p>
        )}
        {isOwner && (
          <div className="grid gap-6 md:grid-cols-[1fr_auto]">
            <UpiAccountForm account={upi} />
            {testCode && (
              <div className="max-w-56 text-sm text-slate-700">
                <p className="font-medium text-slate-900">Try it with ₹1</p>
                <div
                  className="my-2 size-40 *:size-full"
                  // Inline SVG made on the server by the qrcode library.
                  dangerouslySetInnerHTML={{ __html: testCode }}
                />
                <p>Scan this with your own phone and check that the right name appears.</p>
              </div>
            )}
          </div>
        )}
        {changes.length > 0 && (
          <details className="text-sm">
            <summary className="flex min-h-11 cursor-pointer items-center font-medium text-brand-700 md:min-h-0">
              Changes to the UPI ID
            </summary>
            <ul className="mt-2 space-y-2 text-slate-700">
              {changes.map((change) => (
                <li key={change.id} className="break-words">
                  {day.format(new Date(change.created_at))}, {change.changed_by_name ?? "Owner"}:{" "}
                  {change.action === "turned_on" && "turned on"}
                  {change.action === "turned_off" && "turned off"}
                  {change.action === "added" && `added ${change.new_vpa}`}
                  {change.action === "changed" &&
                    (change.old_vpa === change.new_vpa
                      ? "changed the name"
                      : `changed ${change.old_vpa} to ${change.new_vpa}`)}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <h2 className="text-base font-semibold text-slate-900">Automatic, through Razorpay</h2>
      {account ? (
        <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-slate-900">Razorpay</span>
            <Badge tone={account.enabled ? "success" : "neutral"}>
              {account.enabled ? "On" : "Off"}
            </Badge>
            <Badge tone={account.mode === "live" ? "info" : "warning"}>
              {account.mode === "live" ? "Live" : "Test mode"}
            </Badge>
          </div>
          <p className="text-slate-700">
            Key <span className="font-mono">{account.keyId}</span>, connected{" "}
            {day.format(new Date(account.connectedAt))}.
          </p>
          {isOwner && webhookUrl && (
            <div className="space-y-2 rounded-md bg-slate-50 p-3">
              <p className="font-medium text-slate-900">Add this webhook in Razorpay</p>
              <p className="text-slate-700">
                Dashboard → Account &amp; Settings → Webhooks → Add new webhook. Use the same secret
                you entered here, and tick these events:
              </p>
              <p className="font-mono text-xs break-all text-slate-900">{webhookUrl}</p>
              <ul className="list-disc pl-5 font-mono text-xs text-slate-700">
                {EVENTS.map((event) => (
                  <li key={event}>{event}</li>
                ))}
              </ul>
            </div>
          )}
          {isOwner && (
            <div className="flex flex-wrap items-start gap-3">
              <GatewayToggle enabled={account.enabled} />
              <DisconnectGateway />
            </div>
          )}
          <Link href="/fees/online" className="font-medium text-brand-700 hover:underline">
            See online payments and settlements →
          </Link>
        </section>
      ) : (
        <Alert tone="info">
          Razorpay is not connected.{" "}
          {isOwner ? "Connect your Razorpay account below." : "Only the owner can connect them."}
        </Alert>
      )}

      {isOwner && (
        <section aria-labelledby="connect-heading" className="space-y-3">
          <h2 id="connect-heading" className="text-base font-semibold text-slate-900">
            {account ? "Replace keys" : "Connect Razorpay"}
          </h2>
          {!canStoreGatewayKeys() && (
            <Alert tone="warning">
              The server&apos;s encryption key (PAYMENT_KEYS_ENCRYPTION_KEY) is not set, so keys
              cannot be stored yet.
            </Alert>
          )}
          <p className="max-w-2xl text-sm text-slate-600">
            You need a Razorpay account in your business&apos;s name with KYC completed. Start with
            test keys to try it, then replace them with live keys. Razorpay&apos;s fee is deducted
            from each payment before it reaches your bank.
          </p>
          <ConnectGatewayForm connected={Boolean(account)} />
        </section>
      )}
    </div>
  );
}

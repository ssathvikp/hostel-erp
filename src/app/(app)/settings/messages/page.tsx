import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import {
  Alert,
  Badge,
  EmptyState,
  focusRing,
  pageNumber,
  Pager,
  Table,
  TBody,
  Td,
  Th,
  THead,
  Tr,
} from "@/components/ui";
import {
  MessageSettingsForm,
  RetryMessageButton,
} from "@/features/messages/components/MessageForms";
import {
  MESSAGE_KIND_LABELS,
  MESSAGE_STATE_LABELS,
  MESSAGE_STATE_TONES,
} from "@/features/messages/options";
import { getMessages, getMessageSettings, MESSAGE_PAGE_SIZE } from "@/features/messages/queries";
import { PhoneNotifications } from "@/features/push/components/PhoneNotifications";
import { pushPublicKey } from "@/features/push/config";
import { cn } from "@/lib/cn";
import { requireActiveHostel } from "@/lib/hostels/active";
import { smsProvider } from "@/lib/sms/provider";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Messages" };

const at = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

/** What the hostel sends by itself, and what became of each SMS (EP-11). */
export default async function MessagesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { user, hostel } = await requireActiveHostel();
  const params = await searchParams;
  const problems = params.show === "problems";
  const page = pageNumber(params.page);
  const isOwner = user.role === "owner";
  const supabase = await createClient();
  const [settings, log] = await Promise.all([
    getMessageSettings(supabase, hostel.id),
    isOwner ? getMessages(supabase, hostel.id, { problems, page }) : null,
  ]);
  if (isOwner && !log) redirect("/settings/messages");
  const publicKey = pushPublicKey();
  const filter = problems ? "&show=problems" : "";

  return (
    <div className="max-w-4xl space-y-8">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Messages</h1>
        <p className="mt-1 text-sm text-slate-600">
          What {hostel.name} sends by itself. Every SMS costs money, so each kind is off until you
          turn it on.
        </p>
      </div>
      {publicKey && (
        <PhoneNotifications
          publicKey={publicKey}
          description="New messages, complaints and payments to confirm, on this phone, for free. Resident names and amounts are never shown."
        />
      )}
      {!smsProvider() && (
        <Alert tone="warning">
          SMS is not set up on Hostel ERP yet, so no SMS is going out. Your choices are saved for
          when it is.
        </Alert>
      )}
      {!isOwner && <Alert tone="info">Only the owner can change these.</Alert>}
      <section aria-label="Message settings" className="panel p-5 sm:p-6">
        <MessageSettingsForm settings={settings} canEdit={isOwner} />
      </section>

      {log && (
        <section aria-labelledby="log-heading" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 id="log-heading" className="text-base font-semibold text-slate-900">
                SMS log
              </h2>
              <p className="text-sm text-slate-600">The last 180 days.</p>
            </div>
            <nav aria-label="Filter messages" className="flex gap-4 text-sm font-medium">
              {[
                { href: "/settings/messages", label: "All", active: !problems },
                { href: "/settings/messages?show=problems", label: "Problems", active: problems },
              ].map((item) => (
                <Link
                  key={item.label}
                  href={item.href}
                  aria-current={item.active ? "page" : undefined}
                  className={cn(
                    "rounded",
                    focusRing,
                    item.active ? "text-slate-900 underline" : "text-brand-700 hover:underline",
                  )}
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>
          {log.rows.length === 0 ? (
            <EmptyState title={problems ? "Nothing failed" : "No messages yet"} />
          ) : (
            <Table caption="SMS log">
              <THead>
                <tr>
                  <Th>Queued</Th>
                  <Th>Message</Th>
                  <Th>To</Th>
                  <Th>Status</Th>
                  <Th>
                    <span className="sr-only">Actions</span>
                  </Th>
                </tr>
              </THead>
              <TBody>
                {log.rows.map((row) => (
                  <Tr key={row.id}>
                    <Td label="Queued">{at.format(new Date(row.createdAt))}</Td>
                    <Td phone="title" className="whitespace-normal">
                      <span className="font-medium">{MESSAGE_KIND_LABELS[row.kind]}</span>
                      <span className="block text-xs text-slate-500">{row.preview}</span>
                    </Td>
                    <Td label="To">{row.phone}</Td>
                    <Td label="Status" className="whitespace-normal">
                      <Badge tone={MESSAGE_STATE_TONES[row.state]}>
                        {MESSAGE_STATE_LABELS[row.state]}
                      </Badge>
                      {row.sentAt ? (
                        <span className="block text-xs text-slate-500">
                          {at.format(new Date(row.sentAt))}
                        </span>
                      ) : (
                        row.lastError && (
                          <span className="block text-xs text-slate-500">{row.lastError}</span>
                        )
                      )}
                    </Td>
                    <Td phone="actions" className="text-right">
                      {(row.state === "failed" || row.state === "expired") && (
                        <RetryMessageButton
                          id={row.id}
                          label={`${MESSAGE_KIND_LABELS[row.kind]} to ${row.phone}`}
                        />
                      )}
                    </Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          )}
          <Pager
            page={page}
            pageSize={MESSAGE_PAGE_SIZE}
            total={log.total}
            href={(to) => `/settings/messages?page=${to}${filter}`}
          />
        </section>
      )}
    </div>
  );
}

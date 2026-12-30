import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { KeyTag } from "@/components/shell/KeyTag";
import { LegalFooter } from "@/components/shell/LegalFooter";
import { focusRing } from "@/components/ui";
import { pushPublicKey } from "@/features/push/config";
import { dateFormats, LANGUAGES, translator } from "@/features/resident-home/i18n";
import { dictionaryFor } from "@/features/resident-home/i18n/server";
import { DemoBoard } from "@/features/welcome/DemoBoard";
import { ResidentPhone, type PhoneText } from "@/features/welcome/ResidentPhone";
import { cn } from "@/lib/cn";

export const metadata: Metadata = {
  title: { absolute: "Hostel ERP: every bed and every rupee in your hostel" },
  description:
    "Free software for hostels and PGs in India. Beds, rent by UPI, complaints, food and staff, from your phone.",
};

const phones: PhoneText[] = LANGUAGES.map(({ code, label }) => {
  const t = translator(dictionaryFor(code));
  const amount = "₹8,500";
  return {
    code,
    label,
    hello: t("Hello {name}", { name: "Ravi" }),
    bed: t("Room {room}, bed {bed}, since {date}", {
      room: "203",
      bed: "203-B",
      date: dateFormats(code).day("2026-06-01"),
    }),
    items: [
      {
        label: t("Rent"),
        detail: t("{amount} due {date}", { amount, date: dateFormats(code).day("2027-01-05") }),
      },
      {
        label: t("Food menu"),
        detail: t("Today: {meals}", {
          meals: ["Breakfast", "Lunch", "Dinner"].map((meal) => t(meal)).join(", "),
        }),
      },
      { label: t("Notices"), detail: t("{count} on the board", { count: 2 }) },
      { label: t("Complaints"), detail: t("Report a problem in your room") },
      { label: t("Messages"), detail: t("Write to the office or the owner") },
    ],
  };
});

const TODAY = [
  { count: "3", what: "UPI payments to confirm" },
  { count: "1", what: "new complaint", note: "Room 202, tap leaking" },
  { count: "2", what: "complaints past their target", late: true },
  { count: "4", what: "residents waiting for a reply" },
  { count: "!", what: "Staff attendance not marked today" },
];

const REST = [
  {
    name: "Beds",
    does: "Rooms and beds by floor, moving in, moving rooms, leaving, deposits and ID proofs.",
  },
  {
    name: "Money",
    does: "Monthly rent bills, late fees, electricity by meter, cash, cheque and UPI, receipts, expenses and reports you can download.",
  },
  {
    name: "Residents",
    does: "Complaints with photos, a notice board, private messages, and writing to many people through WhatsApp.",
  },
  {
    name: "Every day",
    does: "Food menu and who will not eat, night roll call, visitors at the gate, calling back people who ask about a bed, staff attendance and pay.",
  },
];

const QUESTIONS = [
  {
    ask: "What does it cost?",
    answer: "Nothing. Every hostel gets everything, with no limit on beds and no card to add.",
  },
  {
    ask: "Do you take a share of the rent?",
    answer:
      "No. Residents pay your own UPI ID from their own app, so the money never passes through us.",
  },
  {
    ask: "Must residents install an app or make an account?",
    answer:
      "No. You send each resident a link on WhatsApp. It opens their own page in the phone's browser.",
  },
  {
    ask: "Can my staff see everything?",
    answer:
      "Staff get their own sign-in for the daily work. Staff pay and messages meant only for you stay with you.",
  },
  {
    ask: "What if I want to leave?",
    answer: "Download all your hostel's records whenever you like, and close the account.",
  },
];

function Section({
  id,
  title,
  lead,
  flip = false,
  children,
}: {
  id: string;
  title: string;
  lead: ReactNode;
  /** Words on the right, on wide screens. */
  flip?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="mx-auto grid max-w-6xl gap-8 px-4 py-14 sm:px-6 lg:grid-cols-[5fr_6fr] lg:gap-16 lg:py-24"
    >
      <div className={flip ? "lg:order-last" : undefined}>
        <h2
          id={id}
          className="max-w-[21ch] text-3xl leading-tight font-semibold text-balance sm:text-4xl"
        >
          {title}
        </h2>
        <div className="mt-4 max-w-[52ch] space-y-3 text-lg text-slate-600">{lead}</div>
      </div>
      <div>{children}</div>
    </section>
  );
}

/** What someone sees who has not signed in. Signed-in people go to their dashboard. */
export default function Welcome() {
  return (
    <>
      <div className="relative">
        {/* The painted wall. The board hangs across its edge. */}
        <div aria-hidden="true" className="dado absolute inset-x-0 top-0 bottom-40 bg-brand-800" />
        <div className="relative mx-auto max-w-6xl px-4 pb-10 sm:px-6">
          <header className="flex items-center justify-between py-5 text-white">
            <span className="flex items-center gap-2.5 text-lg font-semibold">
              <KeyTag className="h-8 w-auto" />
              Hostel ERP
            </span>
            <Link
              href="/login"
              className="inline-flex min-h-11 items-center rounded-md px-2 font-medium hover:underline focus-visible:outline-2 focus-visible:outline-white"
            >
              Sign in
            </Link>
          </header>
          <main className="grid items-end gap-8 pt-8 lg:grid-cols-[6fr_5fr] lg:gap-12 lg:pt-14">
            <div className="text-white lg:self-start lg:pt-6">
              <h1 className="max-w-[13ch] text-[2.75rem] leading-[1.02] font-semibold sm:text-6xl lg:text-7xl">
                Every bed, every rupee, every day.
              </h1>
              <p className="mt-5 max-w-[40ch] text-lg text-brand-100">
                Run your hostel or PG from your phone: who is in which bed, who has paid, and what
                needs fixing. Free for every hostel.
              </p>
              <Link
                href="/signup"
                className="mt-7 inline-flex min-h-12 items-center rounded-md bg-white px-6 font-semibold text-brand-800 hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
              >
                Set up your hostel
              </Link>
            </div>
            <DemoBoard />
          </main>
        </div>
      </div>

      <Section
        id="rent"
        title="Rent by UPI, with nothing cut from it"
        lead={
          <p>
            Residents pay your UPI ID directly. They send you the reference number and a screenshot.
            You check your bank, press one button, and the receipt is made.
          </p>
        }
      >
        <ol className="panel divide-y divide-slate-100">
          {[
            ["The resident pays", "They scan your QR code. The amount is already filled in."],
            ["They tell you", "₹8,500, reference ending 4821, with the screenshot."],
            [
              "You confirm",
              "Only after you see the money in your bank. A reused screenshot is flagged.",
            ],
            ["The bill is settled", "The receipt number shows on their page, and in your reports."],
          ].map(([step, detail]) => (
            <li key={step} className="p-5">
              <p className="text-lg font-semibold">{step}</p>
              <p className="mt-0.5 text-slate-600">{detail}</p>
            </li>
          ))}
        </ol>
      </Section>

      <div className="bg-brand-50">
        <Section
          id="residents"
          title="A page for each resident, in their language"
          lead={
            <>
              <p>
                Send a link on WhatsApp. It opens their rent, the week&apos;s food, notices,
                complaints and messages. Nothing to install and no password.
              </p>
              <p>
                If something is too personal for the office, they can write to only the owner.
                {pushPublicKey() && " Rent reminders and replies can reach their phone for free."}
              </p>
            </>
          }
        >
          <ResidentPhone languages={phones} />
        </Section>
      </div>

      <Section
        id="today"
        title="Open it in the morning and see what needs you"
        flip
        lead={
          <p>
            Payments to check, complaints that are late and people waiting for an answer come first.
            When the list is empty, you are done.
          </p>
        }
      >
        <ul className="panel divide-y divide-slate-100" aria-label="An example morning">
          {TODAY.map(({ count, what, note, late }) => (
            <li key={what} className="flex items-start gap-4 px-5 py-4">
              <span
                aria-hidden={count === "!"}
                className={cn(
                  "min-w-9 rounded-md px-2 py-1 text-center font-semibold tabular-nums",
                  late ? "bg-red-700 text-white" : "bg-amber-400 text-slate-900",
                )}
              >
                {count}
              </span>
              <span className="pt-1">
                {what}
                {note && <span className="block text-sm text-slate-600">{note}</span>}
              </span>
            </li>
          ))}
        </ul>
      </Section>

      <section aria-labelledby="rest" className="bg-white">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:py-20">
          <h2 id="rest" className="text-3xl font-semibold sm:text-4xl">
            And the rest of the day&apos;s work
          </h2>
          <dl className="mt-8 divide-y divide-slate-200">
            {REST.map(({ name, does }) => (
              <div key={name} className="grid gap-1 py-5 sm:grid-cols-[12rem_1fr] sm:gap-6">
                <dt className="text-xl font-semibold text-brand-700">{name}</dt>
                <dd className="max-w-[60ch] text-lg text-slate-700">{does}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <Section
        id="start"
        title="From a notebook to this"
        lead={<p>Bring what you already have. You can add the rest as you go.</p>}
      >
        <ol className="space-y-6">
          {[
            [
              "Add your rooms",
              "Say how many rooms and beds each floor has. The board draws itself.",
            ],
            ["Bring your residents", "Type them in, or import a spreadsheet you already keep."],
            [
              "Set the rent and your UPI ID",
              "The month's bills are made together, not one by one.",
            ],
            ["Send each resident their link", "From WhatsApp, on your own number."],
          ].map(([step, detail], i) => (
            <li key={step} className="flex gap-4">
              <span
                aria-hidden="true"
                className="flex size-9 shrink-0 items-center justify-center rounded-md bg-brand-800 font-semibold text-white"
              >
                {i + 1}
              </span>
              <div>
                <p className="text-lg font-semibold">{step}</p>
                <p className="text-slate-600">{detail}</p>
              </div>
            </li>
          ))}
        </ol>
      </Section>

      <section
        aria-labelledby="questions"
        className="mx-auto max-w-3xl px-4 pb-16 sm:px-6 lg:pb-24"
      >
        <h2 id="questions" className="text-3xl font-semibold sm:text-4xl">
          Questions owners ask
        </h2>
        <div className="panel mt-6 divide-y divide-slate-100">
          {QUESTIONS.map(({ ask, answer }) => (
            <details key={ask} className="group">
              <summary
                className={cn(
                  "flex min-h-14 cursor-pointer items-center justify-between gap-4 px-5 py-3 text-lg font-medium",
                  focusRing,
                )}
              >
                {ask}
                <span
                  aria-hidden="true"
                  className="text-2xl leading-none text-brand-600 group-open:rotate-45"
                >
                  +
                </span>
              </summary>
              <p className="max-w-[60ch] px-5 pb-5 text-slate-600">{answer}</p>
            </details>
          ))}
        </div>
      </section>

      <section
        aria-label="Start"
        className="border-t-[3px] border-amber-400 bg-brand-800 text-white"
      >
        <div className="mx-auto flex max-w-6xl flex-col items-start gap-6 px-4 py-14 sm:px-6 md:flex-row md:items-center md:justify-between">
          <p className="max-w-[22ch] text-3xl leading-tight font-semibold text-balance">
            Know tonight which beds are free.
          </p>
          <Link
            href="/signup"
            className="inline-flex min-h-12 items-center rounded-md bg-white px-6 font-semibold text-brand-800 hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
          >
            Set up your hostel
          </Link>
        </div>
      </section>
      <LegalFooter />
    </>
  );
}

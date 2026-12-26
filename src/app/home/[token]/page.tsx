import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { Alert, Badge, focusRing } from "@/components/ui";
import { MEAL_LABELS } from "@/features/mess/options";
import { NoticeBody } from "@/features/notices/components/NoticeBody";
import { NOTICE_KIND_LABELS, NOTICE_KIND_TONES } from "@/features/notices/options";
import { ResidentComplaintList } from "@/features/resident-complaints/components/ResidentComplaintList";
import {
  AskForm,
  ConsentForm,
  HomeComplaintForm,
  SkipMealForm,
} from "@/features/resident-home/components/HomeForms";
import {
  getResidentHome,
  type HomeNotice,
  type HomeQuery,
  type ResidentHome,
} from "@/features/resident-home/queries";
import { rentDetail, RentPanel } from "@/features/upi/components/RentPanel";
import { cn } from "@/lib/cn";
import { addDays, dayLabel, isoWeekday } from "@/lib/days";
import { RESIDENT_NOTICE_VERSION } from "@/lib/legal";
import { todayIst } from "@/lib/validation";

export const metadata: Metadata = {
  title: "Your hostel",
  // The URL is the resident's key: keep it out of search engines and referrers.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export const dynamic = "force-dynamic";

const at = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });
const day = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });

const VIEWS = ["home", "rent", "menu", "notices", "complaints", "questions"] as const;
type View = (typeof VIEWS)[number];

const isView = (value: unknown): value is View => VIEWS.includes(value as View);

function Shell({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto min-h-dvh max-w-md space-y-5 bg-slate-50 px-4 py-6">{children}</main>
  );
}

function Notices({ notices, empty }: { notices: readonly HomeNotice[]; empty: string }) {
  if (notices.length === 0) return empty && <p className="text-sm text-slate-600">{empty}</p>;
  return (
    <ul className="space-y-3">
      {notices.map((notice) => (
        <li
          key={notice.id}
          className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 shadow-xs"
        >
          <div>
            <Badge tone={NOTICE_KIND_TONES[notice.kind]}>{NOTICE_KIND_LABELS[notice.kind]}</Badge>
            <h2 className="mt-1 font-semibold break-words text-slate-900">{notice.title}</h2>
            <p className="text-xs text-slate-500">Posted {at.format(new Date(notice.createdAt))}</p>
          </div>
          <NoticeBody {...notice} />
        </li>
      ))}
    </ul>
  );
}

function Questions({ queries }: { queries: readonly HomeQuery[] }) {
  if (queries.length === 0) {
    return <p className="text-sm text-slate-600">No questions in the last 90 days.</p>;
  }
  return (
    <ul className="space-y-3">
      {queries.map((query) => (
        <li key={query.id} className="space-y-2 rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-start justify-between gap-2">
            <p className="min-w-0 text-sm font-medium break-words whitespace-pre-line text-slate-900">
              {query.question}
            </p>
            <Badge tone={query.answer ? "success" : "warning"}>
              {query.answer ? "Answered" : "Waiting"}
            </Badge>
          </div>
          <p className="text-xs text-slate-500">Asked {at.format(new Date(query.created_at))}</p>
          {query.answer && (
            <p className="border-l-2 border-emerald-300 pl-3 text-sm break-words whitespace-pre-line text-slate-700">
              {query.answer}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section
      aria-label={title}
      className="space-y-4 rounded-lg border border-slate-200 bg-white p-5 shadow-xs"
    >
      <h2 className="font-semibold text-slate-900">{title}</h2>
      {children}
    </section>
  );
}

const REPORTING_OFF = "Reporting is turned off right now. Please tell the warden or the office.";

/** What is for food today, or the latest menu posted on the notice board. */
function menuDetail(home: ResidentHome, posted: string | undefined): string {
  const served = home.meals.filter((item) => item.weekday === isoWeekday(todayIst()));
  if (served.length > 0) {
    return `Today: ${served.map((item) => MEAL_LABELS[item.meal].toLowerCase()).join(", ")}`;
  }
  return posted ?? (home.meals.length > 0 ? "See this week's food" : "Nothing posted yet");
}

const DAYS_SHOWN = 7;

/** The next seven days' food, with a way to skip any meal from tomorrow on. */
function WeekMenu({ home, token }: { home: ResidentHome; token: string }) {
  const today = todayIst();
  const skipping = new Set(home.skipping.map((item) => `${item.day}:${item.meal}`));
  const days = Array.from({ length: DAYS_SHOWN }, (_, i) => addDays(today, i))
    .map((date) => ({
      date,
      meals: home.meals.filter((item) => item.weekday === isoWeekday(date)),
    }))
    .filter((entry) => entry.meals.length > 0);
  if (days.length === 0) return null;
  return (
    <>
      <p className="text-sm text-slate-600">
        Not eating? Tell the kitchen by the day before, so food is not wasted.
      </p>
      {days.map(({ date, meals }) => (
        <Panel key={date} title={date === today ? `Today, ${dayLabel(date)}` : dayLabel(date)}>
          <ul className="space-y-3">
            {meals.map((item) => (
              <li key={item.meal} className="flex items-start justify-between gap-3">
                <div className="min-w-0 text-sm">
                  <p className="font-medium text-slate-900">{MEAL_LABELS[item.meal]}</p>
                  <p className="break-words whitespace-pre-line text-slate-600">{item.items}</p>
                </div>
                {date > today && (
                  <SkipMealForm
                    token={token}
                    day={date}
                    meal={item.meal}
                    label={`${MEAL_LABELS[item.meal]}, ${dayLabel(date)}`}
                    skipping={skipping.has(`${date}:${item.meal}`)}
                  />
                )}
              </li>
            ))}
          </ul>
        </Panel>
      ))}
    </>
  );
}

function MainMenu({ home, base, token }: { home: ResidentHome; base: string; token: string }) {
  const menus = home.notices.filter((notice) => notice.kind === "menu");
  const others = home.notices.filter((notice) => notice.kind !== "menu");
  const open = home.complaints.filter((c) => c.status !== "closed").length;
  const toConfirm = home.complaints.filter((c) => c.status === "resolved").length;
  const waiting = home.queries.filter((q) => !q.answer).length;
  const items: { view: View; label: string; detail: string }[] = [
    { view: "rent", label: "Rent", detail: rentDetail(home.rent) },
    { view: "menu", label: "Food menu", detail: menuDetail(home, menus[0]?.title) },
    {
      view: "notices",
      label: "Notices",
      detail: others.length === 0 ? "Nothing new" : `${others.length} on the board`,
    },
    {
      view: "complaints",
      label: "Complaints",
      detail:
        toConfirm > 0
          ? `${toConfirm} to confirm`
          : open > 0
            ? `${open} open`
            : "Report a problem in your room",
    },
    {
      view: "questions",
      label: "Questions",
      detail: waiting > 0 ? `${waiting} waiting for an answer` : "Ask the hostel office",
    },
  ];
  const pinned = home.notices.filter((notice) => notice.pinned);

  return (
    <>
      <section
        aria-label="Your room"
        className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs"
      >
        <p className="text-sm text-slate-500">Your room</p>
        <p className="text-2xl font-semibold text-slate-900">Room {home.room_number}</p>
        <p className="text-sm text-slate-600">
          Bed {home.bed_label}, since {day.format(new Date(home.since))}
        </p>
      </section>
      <nav aria-label="Main menu">
        <ul className="grid grid-cols-2 gap-3">
          {items.map((item) => (
            <li key={item.view}>
              <Link
                href={`${base}?view=${item.view}`}
                className={cn(
                  "block h-full rounded-lg border border-slate-200 bg-white p-4 shadow-xs hover:border-brand-300 hover:bg-brand-50",
                  focusRing,
                )}
              >
                <span className="block font-semibold text-slate-900">{item.label}</span>
                <span className="mt-1 block text-sm break-words text-slate-600">{item.detail}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {home.consent_version !== RESIDENT_NOTICE_VERSION && (
        <Panel title="Your personal data">
          <p className="text-sm text-slate-600">
            {home.hostel_name} keeps your details to run your stay. Read the{" "}
            <Link href="/legal/residents" className="text-brand-700 underline">
              privacy notice for residents
            </Link>
            , then say if you agree.
          </p>
          <ConsentForm token={token} />
        </Panel>
      )}
      {pinned.length > 0 && <Notices notices={pinned} empty="" />}
    </>
  );
}

/**
 * A resident's own page: a main menu, then the food menu, notices, their
 * complaints and their questions. Opened from the personal link the hostel
 * shares; no account and no SMS.
 */
export default async function ResidentHomePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { token } = await params;
  const { view: requested, raised, photos, sent, proof } = await searchParams;
  const home = await getResidentHome(token);

  if (!home) {
    return (
      <Shell>
        <div className="rounded-lg border border-slate-200 bg-white p-5 text-center">
          <h1 className="text-lg font-semibold text-slate-900">This link no longer works</h1>
          <p className="mt-2 text-sm text-slate-600">
            Links stop when a resident leaves their bed or the hostel makes a new one. Ask the
            hostel office.
          </p>
        </div>
      </Shell>
    );
  }

  const view: View = isView(requested) ? requested : "home";
  const base = `/home/${token}`;
  const heading = {
    home: `Hello ${home.resident_name}`,
    rent: "Rent",
    menu: "Food menu",
    notices: "Notices",
    complaints: "Your complaints",
    questions: "Your questions",
  }[view];

  return (
    <Shell>
      <header>
        {view !== "home" && (
          <Link
            href={base}
            className={cn("rounded text-sm font-medium text-brand-700 underline", focusRing)}
          >
            ← Main menu
          </Link>
        )}
        <p className="mt-1 text-sm text-slate-600">{home.hostel_name}</p>
        <h1 className="text-xl font-semibold text-slate-900">{heading}</h1>
      </header>

      {view === "home" && <MainMenu home={home} base={base} token={token} />}
      {view === "rent" && (
        <RentPanel
          rent={home.rent}
          token={token}
          room={`${home.room_number} bed ${home.bed_label}`}
          sent={sent === "1"}
          proofLost={proof === "lost"}
        />
      )}
      {view === "menu" && (
        <>
          <WeekMenu home={home} token={token} />
          <Notices
            notices={home.notices.filter((notice) => notice.kind === "menu")}
            empty={home.meals.length > 0 ? "" : "No food menu has been posted yet."}
          />
        </>
      )}
      {view === "notices" && (
        <Notices
          notices={home.notices.filter((notice) => notice.kind !== "menu")}
          empty="There are no notices right now."
        />
      )}
      {view === "complaints" && (
        <>
          {typeof raised === "string" && /^\d+$/.test(raised) && (
            <p
              role="status"
              className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800"
            >
              Complaint #{raised} is reported. Come back to this page to follow it.
            </p>
          )}
          {photos === "lost" && (
            <Alert tone="warning">
              A photo could not be saved, but your complaint was. Show the photo to the person who
              comes to fix it.
            </Alert>
          )}
          <Panel title={`Report a problem in room ${home.room_number}`}>
            {home.reporting ? (
              // A new key after each report clears the form.
              <HomeComplaintForm
                key={home.complaints[0]?.id ?? "first"}
                token={token}
                categories={home.categories}
              />
            ) : (
              <p className="text-sm text-slate-600">{REPORTING_OFF}</p>
            )}
          </Panel>
          <ResidentComplaintList complaints={home.complaints} token={token} via="home" />
        </>
      )}
      {view === "questions" && (
        <>
          <Panel title="Ask the hostel office">
            {home.reporting ? (
              <AskForm token={token} />
            ) : (
              <p className="text-sm text-slate-600">{REPORTING_OFF}</p>
            )}
          </Panel>
          <Questions queries={home.queries} />
        </>
      )}
    </Shell>
  );
}

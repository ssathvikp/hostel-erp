import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { Alert, Badge, buttonClass, focusRing } from "@/components/ui";
import {
  HomeSendForm,
  KeepFresh,
  PinForm,
} from "@/features/conversations/components/ConversationForms";
import { MessageList } from "@/features/conversations/components/MessageList";
import type { Audience } from "@/features/conversations/options";
import { getHomeConversation } from "@/features/conversations/queries";
import { LeavingForm, StayingForm } from "@/features/leaving/components/HomeLeaving";
import { MEAL_LABELS } from "@/features/mess/options";
import { NoticeBody } from "@/features/notices/components/NoticeBody";
import { NOTICE_KIND_LABELS, NOTICE_KIND_TONES } from "@/features/notices/options";
import { ResidentComplaintList } from "@/features/resident-complaints/components/ResidentComplaintList";
import {
  ConsentForm,
  HomeComplaintForm,
  SkipMealForm,
} from "@/features/resident-home/components/HomeForms";
import {
  getResidentHome,
  type HomeNotice,
  type ResidentHome,
} from "@/features/resident-home/queries";
import {
  dateFormats,
  translator,
  type DateFormats,
  type Language,
  type Translate,
} from "@/features/resident-home/i18n";
import { LanguagePicker, LanguageProvider } from "@/features/resident-home/i18n/client";
import { getLanguage } from "@/features/resident-home/i18n/server";
import { PhoneNotifications } from "@/features/push/components/PhoneNotifications";
import { pushPublicKey } from "@/features/push/config";
import { rentDetail, RentPanel } from "@/features/upi/components/RentPanel";
import { cn } from "@/lib/cn";
import { addDays, isoWeekday } from "@/lib/days";
import { RESIDENT_NOTICE_VERSION } from "@/lib/legal";
import { todayIst } from "@/lib/validation";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  return {
    title: "Your hostel",
    // The URL is the resident's key: keep it out of search engines and referrers.
    robots: { index: false, follow: false },
    referrer: "no-referrer",
    manifest: `/home/${(await params).token}/manifest.webmanifest`,
    appleWebApp: { capable: true, title: "My hostel" },
  };
}

export const dynamic = "force-dynamic";

/** Everything on the page is written with these. */
interface Words {
  t: Translate;
  dates: DateFormats;
  language: Language;
}

const VIEWS = ["home", "rent", "menu", "notices", "complaints", "messages", "leaving"] as const;
type View = (typeof VIEWS)[number];

const isView = (value: unknown): value is View => VIEWS.includes(value as View);

/** Links sent before questions became messages. */
const RENAMED: Record<string, View> = { questions: "messages" };

/** The painted top of the page, then the page itself on whitewash. */
function Shell({
  header,
  language = "en",
  children,
}: {
  header?: ReactNode;
  language?: Language;
  children: ReactNode;
}) {
  return (
    <div lang={language} className="min-h-dvh bg-slate-50">
      {header && (
        <header className="dado bg-brand-800 px-4 pt-[calc(1.25rem+env(safe-area-inset-top))] pb-5 text-white">
          <div className="mx-auto max-w-md">{header}</div>
        </header>
      )}
      <main className="mx-auto max-w-md space-y-5 px-4 py-6">{children}</main>
    </div>
  );
}

function Notices({
  notices,
  empty,
  words: { t, dates, language },
}: {
  notices: readonly HomeNotice[];
  empty: string;
  words: Words;
}) {
  if (notices.length === 0) return empty && <p className="text-sm text-slate-600">{empty}</p>;
  return (
    <ul className="space-y-3">
      {notices.map((notice) => (
        <li key={notice.id} className="space-y-3 panel p-4">
          <div>
            <Badge tone={NOTICE_KIND_TONES[notice.kind]}>
              {t(NOTICE_KIND_LABELS[notice.kind])}
            </Badge>
            <h2 className="mt-1 font-semibold break-words text-slate-900">{notice.title}</h2>
            <p className="text-xs text-slate-500">
              {t("Posted {date}", { date: dates.postedOn(notice.createdAt) })}
            </p>
          </div>
          <NoticeBody {...notice} t={t} language={language} />
        </li>
      ))}
    </ul>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-4 panel p-5">
      <h2 className="font-semibold text-slate-900">{title}</h2>
      {children}
    </section>
  );
}

const REPORTING_OFF = "Reporting is turned off right now. Please tell the warden or the office.";

/** What is for food today, or the latest menu posted on the notice board. */
function menuDetail(home: ResidentHome, posted: string | undefined, t: Translate): string {
  const served = home.meals.filter((item) => item.weekday === isoWeekday(todayIst()));
  if (served.length > 0) {
    return t("Today: {meals}", {
      meals: served.map((item) => t(MEAL_LABELS[item.meal])).join(", "),
    });
  }
  return posted ?? t(home.meals.length > 0 ? "See this week's food" : "Nothing posted yet");
}

/** One conversation with the office, and a private one with the owner. */
async function Messages({
  home,
  base,
  token,
  audience,
  words: { t, dates, language },
}: {
  home: ResidentHome;
  base: string;
  token: string;
  audience: Audience;
  words: Words;
}) {
  const messages = await getHomeConversation(token, audience);
  const isPrivate = audience === "owner";
  return (
    <>
      <nav aria-label={t("Who reads this")} className="grid grid-cols-2 gap-2">
        {[
          { to: "office", label: t("Hostel office") },
          { to: "owner", label: t("Only the owner") },
        ].map((tab) => (
          <Link
            key={tab.to}
            href={`${base}?view=messages&to=${tab.to}`}
            aria-current={tab.to === audience ? "page" : undefined}
            className={buttonClass({ variant: tab.to === audience ? "primary" : "secondary" })}
          >
            {tab.label}
          </Link>
        ))}
      </nav>
      <p className="text-sm text-slate-600">
        {isPrivate
          ? t("Staff cannot see this. The owner sees your name with what you write.")
          : t("Anyone working in the hostel office can read and answer this.")}
      </p>
      {isPrivate && (
        <p className="border-l-[3px] border-red-600 pl-3 text-sm text-slate-800">
          {t(
            "In danger, or someone is hurting you? Call 112 now. The owner may not read this straight away.",
          )}{" "}
          <a href="tel:112" className="font-semibold text-red-700 underline">
            {t("Call 112")}
          </a>
        </p>
      )}
      {messages === null ? (
        <Panel title={t(home.pin_set ? "Enter your PIN" : "Keep these messages private")}>
          <PinForm token={token} isSet={home.pin_set} />
        </Panel>
      ) : (
        <>
          <KeepFresh />
          {messages.length > 0 && (
            <MessageList
              messages={messages}
              reader="resident"
              otherName={t(isPrivate ? "Owner" : "Hostel office")}
              t={t}
              dates={dates}
              language={language}
            />
          )}
          <section aria-label={t("Write a message")} className="panel p-5">
            {isPrivate || home.reporting ? (
              <HomeSendForm key={audience} token={token} audience={audience} />
            ) : (
              <p className="text-sm text-slate-600">{t(REPORTING_OFF)}</p>
            )}
          </section>
        </>
      )}
    </>
  );
}

const DAYS_SHOWN = 7;

/** The next seven days' food, with a way to skip any meal from tomorrow on. */
function WeekMenu({
  home,
  token,
  words: { t, dates },
}: {
  home: ResidentHome;
  token: string;
  words: Words;
}) {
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
        {t("Not eating? Tell the kitchen by the day before, so food is not wasted.")}
      </p>
      {days.map(({ date, meals }) => (
        <Panel
          key={date}
          title={
            date === today ? t("Today, {date}", { date: dates.weekday(date) }) : dates.weekday(date)
          }
        >
          <ul className="space-y-3">
            {meals.map((item) => (
              <li key={item.meal} className="flex items-start justify-between gap-3">
                <div className="min-w-0 text-sm">
                  <p className="font-medium text-slate-900">{t(MEAL_LABELS[item.meal])}</p>
                  <p className="break-words whitespace-pre-line text-slate-600">{item.items}</p>
                </div>
                {date > today && (
                  <SkipMealForm
                    token={token}
                    day={date}
                    meal={item.meal}
                    label={`${t(MEAL_LABELS[item.meal])}, ${dates.weekday(date)}`}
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

/** The day they move out: told here, confirmed by the office. */
function Leaving({
  home,
  base,
  token,
  words: { t, dates },
}: {
  home: ResidentHome;
  base: string;
  token: string;
  words: Words;
}) {
  const { leaving } = home;
  if (leaving?.confirmed) {
    return (
      <Panel title={t("You leave on {date}", { date: dates.day(leaving.leave_on) })}>
        <p className="text-sm text-slate-600">
          {t("The hostel has confirmed this day and is planning for your bed.")}
        </p>
        <Link
          href={`${base}?view=messages`}
          className={buttonClass({ variant: "secondary", className: "w-full" })}
        >
          {t("Write to the office to change it")}
        </Link>
      </Panel>
    );
  }
  return (
    <>
      {leaving && (
        <Panel title={t("You leave on {date}", { date: dates.day(leaving.leave_on) })}>
          <p className="text-sm text-slate-600">
            {t("The hostel has been told and has not confirmed yet.")}
          </p>
          <StayingForm token={token} />
        </Panel>
      )}
      <Panel title={t(leaving ? "Choose another day" : "Tell the hostel you are leaving")}>
        <p className="text-sm text-slate-600">
          {t(
            "Ask the office how many days of notice your hostel needs, and when your deposit comes back.",
          )}
        </p>
        <LeavingForm key={leaving?.id ?? "first"} token={token} />
      </Panel>
    </>
  );
}

function MainMenu({
  home,
  base,
  token,
  words,
}: {
  home: ResidentHome;
  base: string;
  token: string;
  words: Words;
}) {
  const { t, dates } = words;
  const menus = home.notices.filter((notice) => notice.kind === "menu");
  const others = home.notices.filter((notice) => notice.kind !== "menu");
  const open = home.complaints.filter((c) => c.status !== "closed").length;
  const toConfirm = home.complaints.filter((c) => c.status === "resolved").length;
  const items: { view: View; label: string; detail: string }[] = [
    { view: "rent", label: t("Rent"), detail: rentDetail(home.rent, t, dates) },
    { view: "menu", label: t("Food menu"), detail: menuDetail(home, menus[0]?.title, t) },
    {
      view: "notices",
      label: t("Notices"),
      detail:
        others.length === 0
          ? t("Nothing new")
          : t("{count} on the board", { count: others.length }),
    },
    {
      view: "complaints",
      label: t("Complaints"),
      detail:
        toConfirm > 0
          ? t("{count} to confirm", { count: toConfirm })
          : open > 0
            ? t("{count} open", { count: open })
            : t("Report a problem in your room"),
    },
    {
      view: "messages",
      label: t("Messages"),
      detail: home.office_unread
        ? t("New reply from the office")
        : t("Write to the office or the owner"),
    },
    {
      view: "leaving",
      label: t("Leaving the hostel"),
      detail: !home.leaving
        ? t("Tell the hostel the day you move out")
        : home.leaving.confirmed
          ? t("Confirmed for {date}", { date: dates.day(home.leaving.leave_on) })
          : t("Waiting for the hostel to confirm"),
    },
  ];
  const pinned = home.notices.filter((notice) => notice.pinned);
  const publicKey = pushPublicKey();

  return (
    <>
      <nav aria-label={t("Main menu")}>
        <ul className="panel divide-y divide-slate-100 overflow-hidden">
          {items.map((item) => (
            <li key={item.view}>
              <Link
                href={`${base}?view=${item.view}`}
                className={cn(
                  "flex min-h-16 items-center justify-between gap-3 px-4 py-3 hover:bg-brand-50 focus-visible:-outline-offset-2",
                  focusRing,
                )}
              >
                <span className="min-w-0">
                  <span className="block font-semibold text-slate-900">{item.label}</span>
                  <span className="block text-sm break-words text-slate-600">{item.detail}</span>
                </span>
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  className="size-5 shrink-0 text-slate-400"
                >
                  <path d="m9 6 6 6-6 6" />
                </svg>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {publicKey && (
        <PhoneNotifications
          publicKey={publicKey}
          token={token}
          description="New notices, replies, complaint updates and rent reminders. Names and amounts are never shown."
        />
      )}
      <LanguagePicker />
      {home.consent_version !== RESIDENT_NOTICE_VERSION && (
        <Panel title={t("Your personal data")}>
          <p className="text-sm text-slate-600">
            {t(
              "{hostel} keeps your details to run your stay. Read the notice, then say if you agree.",
              { hostel: home.hostel_name },
            )}
          </p>
          <Link href="/legal/residents" className="block text-sm text-brand-700 underline">
            {t("Privacy notice for residents (in English)")}
          </Link>
          <ConsentForm token={token} />
        </Panel>
      )}
      {pinned.length > 0 && <Notices notices={pinned} empty="" words={words} />}
    </>
  );
}

/**
 * A resident's own page: a main menu, then the food menu, notices, their
 * complaints and their messages. Opened from the personal link the hostel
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
  const { view: requested, raised, photos, sent, proof, to } = await searchParams;
  const home = await getResidentHome(token);

  if (!home) {
    return (
      <Shell>
        <div className="panel p-5 text-center">
          <h1 className="text-lg font-semibold text-slate-900">This link no longer works</h1>
          <p className="mt-2 text-sm text-slate-600">
            Links stop when a resident leaves their bed or the hostel makes a new one. Ask the
            hostel office.
          </p>
        </div>
      </Shell>
    );
  }

  const { language, dictionary } = await getLanguage();
  const words: Words = { t: translator(dictionary), dates: dateFormats(language), language };
  const { t, dates } = words;
  const view: View = isView(requested)
    ? requested
    : (typeof requested === "string" && RENAMED[requested]) || "home";
  const base = `/home/${token}`;
  const heading = {
    home: t("Hello {name}", { name: home.resident_name }),
    rent: t("Rent"),
    menu: t("Food menu"),
    notices: t("Notices"),
    complaints: t("Your complaints"),
    messages: t("Messages"),
    leaving: t("Leaving the hostel"),
  }[view];

  return (
    <LanguageProvider language={language} dictionary={dictionary}>
      <Shell
        language={language}
        header={
          <>
            {view !== "home" && (
              <Link
                href={base}
                className="-mt-2 mb-1 inline-flex min-h-11 items-center rounded text-sm font-medium text-brand-100 underline focus-visible:outline-2 focus-visible:outline-white"
              >
                ← {t("Main menu")}
              </Link>
            )}
            <p className="text-sm text-brand-100">{home.hostel_name}</p>
            <h1 className="text-2xl font-semibold">{heading}</h1>
            {view === "home" && (
              <p className="mt-2 text-brand-50">
                {t("Room {room}, bed {bed}, since {date}", {
                  room: home.room_number,
                  bed: home.bed_label,
                  date: dates.day(home.since),
                })}
              </p>
            )}
          </>
        }
      >
        {view === "home" && <MainMenu home={home} base={base} token={token} words={words} />}
        {view === "rent" && (
          <RentPanel
            rent={home.rent}
            token={token}
            room={`${home.room_number} bed ${home.bed_label}`}
            sent={sent === "1"}
            proofLost={proof === "lost"}
            t={t}
            dates={dates}
          />
        )}
        {view === "menu" && (
          <>
            <WeekMenu home={home} token={token} words={words} />
            <Notices
              notices={home.notices.filter((notice) => notice.kind === "menu")}
              empty={home.meals.length > 0 ? "" : t("No food menu has been posted yet.")}
              words={words}
            />
          </>
        )}
        {view === "notices" && (
          <Notices
            notices={home.notices.filter((notice) => notice.kind !== "menu")}
            empty={t("There are no notices right now.")}
            words={words}
          />
        )}
        {view === "complaints" && (
          <>
            {typeof raised === "string" && /^\d+$/.test(raised) && (
              <p
                role="status"
                className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800"
              >
                {t("Complaint #{number} is reported. Come back to this page to follow it.", {
                  number: raised,
                })}
              </p>
            )}
            {photos === "lost" && (
              <Alert tone="warning">
                {t(
                  "A photo could not be saved, but your complaint was. Show the photo to the person who comes to fix it.",
                )}
              </Alert>
            )}
            <Panel title={t("Report a problem in room {room}", { room: home.room_number })}>
              {home.reporting ? (
                // A new key after each report clears the form.
                <HomeComplaintForm
                  key={home.complaints[0]?.id ?? "first"}
                  token={token}
                  categories={home.categories}
                />
              ) : (
                <p className="text-sm text-slate-600">{t(REPORTING_OFF)}</p>
              )}
            </Panel>
            <ResidentComplaintList
              complaints={home.complaints}
              token={token}
              via="home"
              t={t}
              dates={dates}
            />
          </>
        )}
        {view === "leaving" && <Leaving home={home} base={base} token={token} words={words} />}
        {view === "messages" && (
          <Messages
            home={home}
            base={base}
            token={token}
            audience={to === "owner" ? "owner" : "office"}
            words={words}
          />
        )}
      </Shell>
    </LanguageProvider>
  );
}

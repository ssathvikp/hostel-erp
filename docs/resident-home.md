# The resident's own page

Each resident gets a page of their own, opened from a personal link. It
needs no account, password or SMS provider. A resident can also have a username
and password that open the same page from any phone:
[resident-accounts.md](resident-accounts.md).

| Main menu  | What is there                                                                                |
| ---------- | -------------------------------------------------------------------------------------------- |
| (top)      | Their room and bed; the newest notice or event, or the one kept at the top                   |
| Food menu  | First in the menu, with the next meal; the week's food, and menus the owner has posted       |
| Rent       | What they owe, paying by UPI, sending the screenshot, and what the hostel answered; receipts |
| Notices    | Notices and events, from "See all"; not in the menu                                          |
| Complaints | Report a problem in their room with photos, follow it, then confirm the fix or say it is not |
| Messages   | Write to the hostel office, with a photo; replies appear there                               |
| Leaving    | Tell the hostel the day they move out, and see when it is confirmed                          |
| Username   | Their username, and choosing or changing the password; only if the office made an account    |
| Settings   | The language, phone notifications, and the privacy notice                                    |
| (bottom)   | The house rules, when the owner has posted them                                              |

## For the hostel

- **Notice board** (`/notices`): the owner posts a message, a photo or PDF,
  or both, and chooses how long it stays: today, a few days, a week, 30 days,
  until a day, or until removed. Staff can read it but not post.
- **Sharing a page**: on a resident's record, "Resident's own page" makes
  the link. Send it on WhatsApp, copy it, or let them scan the QR code.
- **Replace link** if a phone is lost or a link was passed around: the old
  one stops at once. It also signs them out on every phone, and removes a
  password that was chosen from the old link.
- **Inbox** (`/inbox`): one conversation per resident with the office, which
  all staff read. Those waiting for a reply come first, longest waiting at the top. "Mark as
  finished" ends one that needs no reply.
- Complaints from the page join `/complaints` and are routed as usual.
- Settings → Complaints → Residents turns reporting and messages to the
  office off. The page still shows the room, menu and notices.

- **Rent** shows once the hostel has turned on UPI
  ([online-payments.md](online-payments.md)). A payment stays "waiting" until
  someone at the hostel confirms it.

## Receipts

`/home/<token>/receipts` lists what the hostel has received from the resident,
by financial year (April to March), to print or save as a PDF, and one payment
at a time. Void payments and cheques that have not cleared are left out. The
paper is in English and names the hostel, for example for a house rent claim.
It does not show the owner's PAN, which the app does not hold.

## Leaving

The resident picks the day they move out (today to a year ahead) and may add a
note. Until the office confirms, they can change the day or say they are
staying. Confirming, under "Beds opening soon" on the occupancy page, puts them on notice. It confirms the notice on the screen,
so it is refused if the resident has changed the day since. From then on only the office can
undo it ("They are staying", in the same place), because the bed may be promised
to someone. The resident can then give a new day. Nothing is vacated by itself: the dashboard says
when a bed is due to be vacated, and vacating it finishes the notice. The app
does not enforce a notice period; the page tells residents to ask.

## Messages

- One conversation with the hostel office. All staff can read and answer it, and
  the page says so.
- An open conversation refreshes every 30 seconds, but not while something is
  being written.
- Until 2 January 2027 residents could also write to only the owner, behind a
  PIN. Those messages are kept. The owner reads them under "Only you" in the
  Inbox, and replies under Office. Row-level security and the storage policy
  still hide them and their photos from staff. Why it went and where the code is:
  [REMOVED_FEATURES_FOR_THE_FUTURE.md](../REMOVED_FEATURES_FOR_THE_FUTURE.md).

## Languages

The page is in English, Hindi, Telugu and Tamil (`src/features/resident-home/i18n`).
The first visit shows a popup to choose the language, and says it can be changed
at any time in Settings on the page. The choice is kept in a cookie on that phone. English text in the code is the key; a missing
translation shows English, and `tests/unit/resident-language.test.ts` fails.
**The translations were drafted by machine: a speaker of each language should
read them before hostels rely on them.** The privacy notice is in English only.

What people write is not translated by the app. Where the browser has its own
translator (Chrome on computers), messages and notices get a Translate button.
The text stays on the device, the original is a tap away, and a translation
that changes any number is refused. Translating on every phone needs a paid
service and is not built ([the plan](plan-payments-messages-attendance.md)).

## Security

- The link alone proves who someone is, so **whoever holds it can
  see that resident's page, including what they owe and the payments they
  sent, and report in their name**. Receipts show their full
  name and payment references. The page shows no phone number of theirs, no ID
  and no other residents. A screenshot cannot be opened again from it.
- The link is 24 random bytes, works only while the resident holds a bed in an
  active hostel, and is kept out of search engines and referrers.
- The page does not ask for consent to the privacy notice for now; it can be
  read from Settings ([data-protection.md](data-protection.md)).
- `resident_home*` functions run only with the service role from the
  server, and check the link on every call. Members of the hostel can read
  its links (to share them again); nobody else can.
- Limits: 5 complaints (shared with the room QR code), 20 messages and 5
  payments per resident a day.
- Notice files are private and served by links that last an hour. Their real
  type is checked from their contents.
- Erasing a resident deletes their links, username and
  password, conversations, photos and PIN.

No SMS is sent for complaints raised here, because the resident follows them
on the page. The room QR code with SMS codes
([resident-complaints.md](resident-complaints.md)) still works alongside.

Tests: `tests/integration/resident-home.test.ts`,
`tests/integration/conversations.test.ts`,
`tests/e2e/resident-home.spec.ts` and `tests/unit/notices.test.ts`.

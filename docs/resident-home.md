# The resident's own page

Each resident gets a page of their own, opened from a personal link. It
needs no account, password or SMS provider. A resident can also have a username
and password that open the same page from any phone:
[resident-accounts.md](resident-accounts.md).

| Main menu  | What is there                                                                                |
| ---------- | -------------------------------------------------------------------------------------------- |
| (top)      | Their room and bed, and since when                                                           |
| Rent       | What they owe, paying by UPI, sending the screenshot, and what the hostel answered; receipts |
| Food menu  | The week's food, a way to skip a coming meal, and menus the owner has posted                 |
| Notices    | Notices, events and house rules                                                              |
| Complaints | Report a problem in their room with photos, follow it, then confirm the fix or say it is not |
| Messages   | Write to the hostel office, or to only the owner, with a photo; replies appear there         |
| Leaving    | Tell the hostel the day they move out, and see when it is confirmed                          |
| Username   | Their username, and choosing or changing the password; only if the office made an account    |

## For the hostel

- **Notice board** (`/notices`): the owner posts a message, a photo or PDF,
  or both, with an optional last day. Staff can read it but not post.
- **Sharing a page**: on a resident's record, "Resident's own page" makes
  the link. Send it on WhatsApp, copy it, or let them scan the QR code.
- **Replace link** if a phone is lost or a link was passed around: the old
  one stops at once. It also signs them out on every phone, and removes a
  password that was chosen from the old link.
- **Inbox** (`/inbox`): one conversation per resident with the office, which
  all staff read, and one marked "Only you" that only the owner sees. Those
  waiting for a reply come first, longest waiting at the top. "Mark as
  finished" ends one that needs no reply.
- Complaints from the page join `/complaints` and are routed as usual.
- Settings → Complaints → Residents turns reporting and messages to the
  office off. Messages to only the owner still work, and the page still shows
  the room, menu and notices.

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

## Messages to only the owner

- Staff cannot read, count or open them, or their photos: row-level security
  and the storage policy both leave them out, and the functions answer staff
  as if the conversation did not exist.
- Staff can see a resident's link, so the link is not enough. The resident
  sets a **4-digit PIN** on first use. It opens the messages for 30 minutes on
  that phone. Five wrong tries wait an hour; ten need the owner.
- The owner cannot write there first: until the resident has a PIN, staff could
  choose one and read it. The owner's page says so and asks for the PIN.
- **Forgot the PIN**: only the owner can remove it, from that conversation.
  The page then starts empty, so whoever chooses the new PIN cannot read what
  was written before. The owner keeps it all.
- The page does not say that the owner has replied until the PIN is entered,
  because anyone with the link would see it. For the same reason the phone
  notification of a private reply looks like that of any other message.
- An open conversation refreshes every 30 seconds, but not while something is
  being written.
- They are private, not anonymous: the page says that the owner sees the
  name. It also shows 112, as the owner may not read a message straight away.

## Languages

The page is in English, Hindi, Telugu and Tamil (`src/features/resident-home/i18n`).
It follows the phone's language until the resident picks one, which is kept
in a cookie on that phone. English text in the code is the key; a missing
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
- The page asks for consent to the privacy notice until it is given
  ([data-protection.md](data-protection.md)). It then shows when they agreed,
  with "Withdraw my consent" and a step that says what that changes: the
  withdrawal is recorded, and the stay and its records go on. They can agree
  again. Every consent keeps both dates in `resident_consents`.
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

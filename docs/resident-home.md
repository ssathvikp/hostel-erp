# The resident's own page

Each resident gets a page of their own, opened from a personal link. It
needs no account, password or SMS provider.

| Main menu  | What is there                                                                                |
| ---------- | -------------------------------------------------------------------------------------------- |
| (top)      | Their room and bed, and since when                                                           |
| Rent       | What they owe, paying by UPI, sending the screenshot, and what the hostel answered           |
| Food menu  | The week's food, a way to skip a coming meal, and menus the owner has posted                 |
| Notices    | Notices, events and house rules                                                              |
| Complaints | Report a problem in their room with photos, follow it, then confirm the fix or say it is not |
| Questions  | Ask the hostel office; the answer appears on the page                                        |

## For the hostel

- **Notice board** (`/notices`): the owner posts a message, a photo or PDF,
  or both, with an optional last day. Staff can read it but not post.
- **Sharing a page**: on a resident's record, "Resident's own page" makes
  the link. Send it on WhatsApp, copy it, or let them scan the QR code.
- **Replace link** if a phone is lost or a link was passed around: the old
  one stops at once.
- **Questions** (`/questions`): owners and staff answer; oldest first.
- Complaints from the page join `/complaints` and are routed as usual.
- Settings → Complaints → Residents turns reporting and questions off. The
  page still shows the room, menu and notices.

- **Rent** shows once the hostel has turned on UPI
  ([online-payments.md](online-payments.md)). A payment stays "waiting" until
  someone at the hostel confirms it.

## Security

- The link is the only proof of who someone is, so **whoever holds it can
  see that resident's page, including what they owe and the payments they
  sent, and report in their name**. The page shows no phone number, ID or
  other residents. A screenshot cannot be opened again from it.
- It is 24 random bytes, works only while the resident holds a bed in an
  active hostel, and is kept out of search engines and referrers.
- The page asks for consent to the privacy notice until it is given
  ([data-protection.md](data-protection.md)).
- `resident_home*` functions run only with the service role from the
  server, and check the link on every call. Members of the hostel can read
  its links (to share them again); nobody else can.
- Limits: 5 complaints (shared with the room QR code), 10 questions and 5
  payments per resident a day.
- Notice files are private and served by links that last an hour. Their real
  type is checked from their contents.
- Erasing a resident deletes their links and questions.

No SMS is sent for complaints raised here, because the resident follows them
on the page. The room QR code with SMS codes
([resident-complaints.md](resident-complaints.md)) still works alongside.

Tests: `tests/integration/resident-home.test.ts`,
`tests/e2e/resident-home.spec.ts` and `tests/unit/notices.test.ts`.

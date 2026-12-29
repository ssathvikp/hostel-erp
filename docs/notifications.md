# Phone notifications

Free notifications through the browser ("web push"), for residents and for the
hostel. No account and no cost for each message.

## Who gets what

| Who             | When                                                                                                                                  |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Resident        | New notice or menu, a reply, a complaint marked as fixed, a payment confirmed or not received, the day they leave confirmed, rent due |
| Owner and staff | A new message, a new complaint, a complaint that is not fixed, a payment to confirm, a resident leaving                               |
| Owner alone     | A private message                                                                                                                     |

Rent reminders go out in the morning, three days before the due date, on the
day, and three days after, unless a payment is waiting for the hostel to
confirm. They never go out before 8 in the morning or after 9 at night in
India, however often the job runs. They use the daily job (`/api/cron/outbox`), so they need `CRON_SECRET`.

A notification shows on a locked phone. It never holds a name, an amount or
what a message says: only the hostel's name and, for example, "New message".

## Turning them on

Residents: the main menu of their page. Owners and staff: under the Inbox, or
Settings, Messages. Each person agrees once on each phone. An iPhone allows it
only from a page added to the Home Screen; the page explains how. Some Android
phones delay notifications to save battery, so they add to WhatsApp and calls
and do not replace them.

## Setting up

1. Run `npx web-push generate-vapid-keys` once for each environment.
   (`npm run env:local` does it for a laptop.)
2. Set `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`. `VAPID_SUBJECT` is optional.

Without keys the switch is hidden and nothing is sent. Never change the keys
later: everyone would have to turn notifications on again.

## How it is kept safe

- The browser's address and keys are in `private.push_subscriptions`, which no
  API role can read. They are not part of the export.
- A resident's row belongs to one link. When the link is replaced or the stay
  ends, that phone gets nothing more, so an old holder never learns the new link.
- An owner's or staff member's row belongs to one sign-in, and stops when they sign out.
- The server sends only to the push services of Google, Mozilla, Apple and
  Microsoft (`src/features/push/hosts.ts`), over https.
- `public/sw.js` stores no pages.
- A tap by the owner or staff goes through `/open`, which picks the hostel the
  notification is about, if they belong to it.
- Sending happens after the answer to the person, 20 phones at a time, and a
  failure never undoes what was saved. A phone whose service says it is gone is forgotten.

## Known limits

- Checked on 29 December 2026 in Chrome on a computer: a reply from the hostel
  went through Google's service and reached the resident's browser. Not yet
  seen on a phone, which needs the app on an https address.

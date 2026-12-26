# Messages to residents, workers and owners (EP-11)

Hostel ERP sends reminders, receipts and alerts by itself. Everything goes
through two queues, `sms_outbox` and `email_outbox`; nothing in the database
talks to a provider. Owners choose what is sent at **Settings → Messages**.
Each SMS costs money and reaches a real person, so everything except the
alert for overdue complaints is off until the owner turns it on.

| Message               | Goes to                          | When                                                                                              |
| --------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------- |
| Fee reminder          | Resident, SMS                    | Once per invoice, 0 to 10 days before it is due                                                   |
| Overdue reminder      | Resident, SMS                    | The total overdue, repeated every 1 to 30 days, 1 to 10 times                                     |
| Payment receipt       | Resident, SMS                    | Payments, advances and deposits received; a cheque's when it clears                               |
| Bed given or left     | Resident, SMS                    | When a stay starts, moves or ends                                                                 |
| Bed changes by staff  | Owner, email                     | When someone other than the owner did it                                                          |
| Complaint overdue     | Worker by SMS, then owner, email | The worker at once; the owner if it is still open an hour later, or at once if nobody is assigned |
| Code, complaint steps | Resident, SMS                    | See [resident-complaints.md](resident-complaints.md)                                              |

## Rules

- Reminders are queued daily at 07:30 India time by
  `private.queue_fee_reminders`. A cheque waiting to clear counts as paid.
- A payment or a voided invoice cancels reminders that are still waiting.
- A message has an expiry (2 days for a reminder, 7 for most others), so an
  outage never sends stale news. Without a provider, or without a template
  for that kind, messages wait and then expire.
- Each message has a dedupe key, so nothing is queued twice.
- Importing from a spreadsheet sends nothing.
- The owner's log keeps 180 days and shows why a message failed, with
  "Send again". Private links inside complaint messages are not shown.
  Erasing a resident deletes their messages.

Delivery runs right after the staff action that queued a message, and from
`GET /api/cron/outbox`. Reminders depend on the latter, so run it at least
once a day after 07:30 (`vercel.json` does).

## Setting up SMS

1. Register these texts on the DLT platform, exactly as they are in
   `src/lib/sms/messages.ts`; `{#var#}` marks a variable.
2. Make an MSG91 Flow for each and put its template id in
   `MSG91_TEMPLATE_<KIND>`: `FEE_DUE`, `FEE_OVERDUE`, `PAYMENT_RECEIPT`,
   `STAY_STARTED`, `STAY_ENDED`, `COMPLAINT_OVERDUE`, besides
   `RESIDENT_CODE` and `COMPLAINT_UPDATE`, which are always needed.

## Writing to many residents yourself

**Messages** (`/messages`) is for "no water tomorrow, 10 to 12". The owner or
staff write it once, choose everyone, a floor, a room or those with overdue
rent, and send it for free:

- **WhatsApp, one by one.** Each name has a button that opens WhatsApp with
  the message written. The person taps send and comes back; the list keeps
  who is done.
- **One group.** Copy the message, or open it in WhatsApp, and pick the
  hostel's group. Not offered for a message with someone's name, dues or link.
- **Notice board.** Post the same text to the residents' own pages.

The app cannot send WhatsApp messages by itself for free, and cannot tell
whether one was sent or read: "sent" means someone opened it. Programs that
drive a personal WhatsApp account break its terms and get numbers banned, so
this app has none.

Messages are kept for 90 days and are in the export. Erasing a resident
removes them from the lists. Tests:
`tests/integration/resident-messages.test.ts`,
`tests/unit/resident-messages.test.ts` and `tests/e2e/messages.spec.ts`.

Tests: `tests/integration/messages.test.ts`, `tests/unit/sms.test.ts`,
`tests/unit/import.test.ts` (log states) and `tests/e2e/operations.spec.ts`.

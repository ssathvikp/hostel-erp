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

## Writing to many residents

**Messages** (`/messages`) is for owners and staff. Write once, choose who,
see exactly who gets it, send, and read what happened to each person.

| Button                   | Who is ticked already                          | What it names         |
| ------------------------ | ---------------------------------------------- | --------------------- |
| Send fee reminder        | A bill is open, not late, nothing paid on it   | The amount, due date  |
| Send pending fee message | Something is late, or a bill is part paid      | What is left of those |
| Write to many people     | Everyone, a floor, a room, chosen, or who owes | Anything              |

A person fits one fee message at a time. Cheques and UPI payments waiting to
be confirmed are taken off first; if that covers everything, the person is
shown as waiting to be confirmed and cannot be chosen. People without a bed
today are not listed, even if they owe.

**How it goes out**

1. **Their own page**, in the conversation with the office, and a phone
   notification if they turned it on. Free, sent by the app at once.
2. **SMS**, only for fee messages, only by the owner, and only if the provider
   has both the `FEE_DUE` and `FEE_OVERDUE` templates. It uses those words, not
   the text written. "Overdue" is used only when something is late. Without a
   provider the choice is not shown.
3. **WhatsApp**, only for a message with `{link}`, one by one from the report:
   each name opens WhatsApp with the message written. A general message can also go to a group or the notice
   board; one with a name, dues or link cannot.

A message with `{link}` goes only by WhatsApp: it is the link to that page.

**What the report says.** "On their page" means the app put it there, and "no
link given yet" that they had no way to open it then: no private link, and no
username with a password that is turned on. The report says how to send them one.
"Phone notification sent" and "SMS sent" mean the service took it. With
`SMS_PROVIDER=log` (development only) the choice is still shown, marked as test
mode, and the report says "SMS written to the test log, not sent". It goes by
the provider set now, so an old report changes if the provider does.
"Opened in WhatsApp" means someone opened the chat. None of these mean it was
read, and the app never says so.

**Rules, all in `private.send_mass_message`**

- Amounts are read in the transaction that sends. Someone who paid, left or no
  longer fits is passed over with the reason; nobody is added.
- One `request_id` is one message, so a double tap or refresh sends once.
- The same words within 10 minutes need a second yes.
- Someone who got a fee message today, by this page, WhatsApp or SMS, is not
  ticked, and is passed over unless named again.
- A message to many does not answer a resident's question and does not appear
  in the Inbox until the resident replies.

The app cannot send WhatsApp messages by itself for free. Programs that drive
a personal WhatsApp account break its terms and get numbers banned, so this
app has none.

The report is kept for 90 days and is in the export. Erasing a resident
removes them. Tests: `tests/integration/mass-messages.test.ts`,
`tests/integration/resident-messages.test.ts`,
`tests/unit/resident-messages.test.ts` and `tests/e2e/messages.spec.ts`.

Tests: `tests/integration/messages.test.ts`, `tests/unit/sms.test.ts`,
`tests/unit/import.test.ts` (log states) and `tests/e2e/operations.spec.ts`.

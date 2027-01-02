# Rent by UPI and online

There are two ways for residents to pay from their phone. A hostel can use
either, both or neither.

|                       | UPI to the hostel's own ID            | Razorpay                     |
| --------------------- | ------------------------------------- | ---------------------------- |
| Cost                  | Nothing                               | Razorpay's fee               |
| Needs an account with | Nobody; the hostel's UPI ID is enough | Razorpay, with KYC           |
| Who records it        | A person, after checking the bank     | The gateway's signed message |

## UPI to the hostel's own ID

1. The owner enters the UPI ID at Settings → Online payments, sends one
   rupee to it to check, and turns it on.
2. Rent on the [resident's own page](resident-home.md) shows what is owed, a
   button that opens a UPI app, and a QR code. The resident pays, then sends
   the screenshot. They are not asked for the UPI reference (UTR).
3. The payment waits, with its screenshot, at the top of **Fees** under
   "Payments to confirm". The owner or staff check that the money is in the bank and
   choose **Received**, or **Not received** with a reason the resident sees.
4. Only then is a payment recorded, with a receipt number. Anything over the
   dues becomes the resident's credit.

### Why a person confirms

Money goes straight from the resident's bank to the hostel's. No bank tells
Hostel ERP about it, so the app cannot know that it arrived. **A screenshot
is not proof**: fake ones are easy to make. Match the amount, the
day and the payer with the bank statement or UPI app, never with the
screenshot alone.

### What limits fraud

- The same screenshot sent twice is pointed out.
- The same amount for the same day, sent again within 10 minutes, is refused.
- Claims sent with a reference (before 1 January 2027) keep it, and it works
  once per hostel.
- A resident can claim at most what they owe, up to 5 times a day, for a
  payment made in the last 30 days.
- Every change of UPI ID is kept with who made it and when, and staff cannot
  change it. Someone who changes it receives the rent, so look at this list
  if money does not arrive.
- The claim keeps the UPI ID that was shown when it was paid.
- While a claim waits, late fees hold off for up to 3 days and reminders for
  up to 7. After that they start again, so a false claim gains little.

### Screenshots

They live in the private bucket `payment-proofs`, are checked by content, and
are deleted 90 days after the decision. `file_deletions` lists files to
remove; `/api/cron/outbox` removes them.

Tests: `tests/integration/upi-claims.test.ts`,
`tests/integration/file-deletions.test.ts`, `tests/unit/upi.test.ts` and
`tests/e2e/upi.spec.ts`. Opening a real UPI app can be tried only on a phone.

## Razorpay (E13-T10)

Residents pay rent by UPI, card or netbanking from a link, straight into
the hostel's **own** Razorpay account. Hostel ERP never holds resident
money; it creates the link, and the gateway's signed webhook records the
payment.

### For an owner

1. Create a Razorpay account in the business's name and complete KYC.
   Start with **test mode** keys.
2. In Hostel ERP: Settings → Online payments. Paste the key id and key
   secret, and choose a long random webhook secret.
3. In the Razorpay dashboard: Account & Settings → Webhooks → Add new
   webhook. Use the URL shown on the settings page
   (`https://<site>/api/webhooks/payments/<token>`), the same webhook
   secret, and the events `payment_link.paid`, `payment.failed`,
   `refund.processed` and `settlement.processed`.
4. On any invoice with something due, **Make a payment link**. Copy it,
   send it on WhatsApp, or let the resident scan the QR code. When they
   pay, the payment appears on the invoice with a receipt number, as
   **Online (gateway)**.
5. Fees → Online shows what was collected, Razorpay's fees, refunds and
   what was settled to the bank, for any date range.

Switch to live keys with **Replace keys** once a test payment has gone
through end to end.

### How it works

- **Keys:** encrypted in the app with AES-256-GCM
  (`src/lib/crypto/secret-box.ts`) using `PAYMENT_KEYS_ENCRYPTION_KEY`
  before they are stored; the encrypted columns are not selectable by any
  signed-in user. Only the server reads them, with the service role, to
  create a link or verify a webhook. Losing the encryption key means owners
  must reconnect; never change it casually.
- **Links:** one live link per invoice for its open balance (less cheques
  still clearing), valid 15 days. If the balance changes, a new link
  replaces the old one, which is cancelled at the gateway.
- **Webhook** (`src/app/api/webhooks/payments/[token]/route.ts`): the token
  only names the hostel. The body must be signed with that hostel's webhook
  secret (HMAC-SHA256 over the raw body) and carry an event id.
  `collect_gateway_event` stores each event id, and each gateway payment
  id, once: replays change nothing.
- **Recording:** the payment is recorded against the invoice as far as it
  is still due; anything beyond (it was paid in cash meanwhile) becomes the
  resident's credit and is applied to their other open invoices. Nobody
  signed in can record an `online` payment by hand.
- **Refunds** made in Razorpay void the payment; after a partial refund the
  part kept is recorded again as a new receipt. A refund of money that went
  to credit comes out of credit. Whatever cannot be taken back (the credit
  was already used) is shown on the reconciliation page, never dropped.
- **Suspended hostels and read-only accounts:** money a resident pays is
  always kept on the gateway record. A suspended hostel cannot take new
  payments, so such a payment shows as "needs attention" for the owner to
  settle by hand. Read-only mode (EP-14) does not stop the webhook.

### Testing

- `tests/integration/online-payments.test.ts`: secrets unreadable, links,
  idempotent recording, extra as credit, refunds, settlements,
  reconciliation, suspended hostels.
- `tests/unit/razorpay-webhook.test.ts` and `tests/unit/secret-box.test.ts`.
- `tests/e2e/online-payments.spec.ts`: replays signed webhooks against the
  running app (a forged one is refused, a replay is a duplicate) and checks
  the invoice and reconciliation pages.

A real Razorpay test-mode journey (create a link, pay with a test UPI id,
refund from the dashboard) should be run once keys exist; it cannot run in
CI.

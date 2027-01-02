# Work plan: payment proof, messages to residents, staff attendance

Written 26 December 2026 against branch `feat/backlog-completion`, commit
`0c1a9bd`. **Stages 0 to 6 are built** on branch
`feat/payments-messages-attendance` (one commit per stage). Stages 7 and 8 are
built on `feat/new-look-and-inbox`: [notifications.md](notifications.md) and
[resident-home.md](resident-home.md). The rest is described in
[online-payments.md](online-payments.md), [messages.md](messages.md),
[operations.md](operations.md) and [billing.md](billing.md); where those differ
from this plan, they are right.

**Contents**

1. [How to start](#1-how-to-start)
2. [What you asked for, and what already exists](#2-what-you-asked-for-and-what-already-exists)
3. [WhatsApp: is it free?](#3-whatsapp-is-it-free)
4. [Decisions, with the default for each](#4-decisions-with-the-default-for-each)
5. [Rules for all the work](#5-rules-for-all-the-work)
6. [Stage 0: prepare](#stage-0-prepare)
7. [Stage 1: free for everyone](#stage-1-free-for-everyone)
8. [Stage 2: UPI payments with screenshot proof](#stage-2-upi-payments-with-screenshot-proof)
9. [Stage 3: messages to residents](#stage-3-messages-to-residents)
10. [Stage 4: staff attendance](#stage-4-staff-attendance)
11. [Stage 5: dashboard, beds and complaints](#stage-5-dashboard-beds-and-complaints)
12. [Stage 6: documents and full checks](#stage-6-documents-and-full-checks)
13. [Stage 7, optional: free phone notifications](#stage-7-optional-free-phone-notifications)
14. [Stage 8, future goal: private messages to the owner, with translation](#stage-8-future-goal-private-messages-to-the-owner-with-translation)
15. [What only you can do](#what-only-you-can-do)
16. [Not in this plan](#not-in-this-plan)
17. [Sources](#sources)

---

## 1. How to start

Open Claude Code in this folder and paste:

```text
Read docs/plan-payments-messages-attendance.md in full, then build stages 0 to 6
in order. Use the default for every decision in section 4. Finish a stage's
"Done when" list before starting the next, and commit after each stage. Do not
push, and do not start stages 7 or 8. The SQL in the plan is a sketch: check it
against the current code before you use it. At the end tell me what works, what
you could not test, and what I must try on a real phone.
```

To do only part of it, name the stages. Stages 1 to 4 do not depend on each
other. Stage 5 uses 2, 3 and 4. Stage 6 comes last.

Docker Desktop must be running first, because the local database runs in it.

---

## 2. What you asked for, and what already exists

| You asked for                       | Today                                                                                        | Work left                                           |
| ----------------------------------- | -------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Track all the beds                  | **Works.** `/occupancy`, `/rooms`, and "Beds today" on the dashboard                         | Check only (stage 5)                                |
| See who paid their fee              | **Works.** `/fees`, overdue list on the dashboard, `/reports`                                | None                                                |
| Screenshot proof of payment         | Missing. Staff type in payments by hand                                                      | **Stage 2**                                         |
| Mass notifications                  | Partly. `/notices` shows on every resident's page. SMS is built but needs a provider account | **Stage 3**                                         |
| WhatsApp for free                   | "Send on WhatsApp" exists for one person at a time                                           | **Stage 3**, see section 3                          |
| Track staff attendance              | Missing. "Night roll call" is for residents                                                  | **Stage 4**                                         |
| Residents raise complaints          | **Works.** From their own page and from the QR code in the room                              | None                                                |
| Owner sees complaints on dashboard  | **Works**, but only as counts at the bottom of the page                                      | New ones move to the top (stage 5)                  |
| Free for everyone (said separately) | Not yet: a new owner gets 14 days, then the account becomes **read-only**                    | **Stage 1**, or free users are locked out on day 15 |
| Private message to the owner        | Partly. Residents can ask questions, but all staff can read them                             | **Stage 8**, future goal                            |
| Translation for both sides          | Missing                                                                                      | **Stage 8**, future goal                            |

---

## 3. WhatsApp: is it free?

**Automatic mass sending is not free. Sending by hand, with the app preparing
everything, is free.**

| Way                                          | Cost                  | Automatic?            | Verdict                                                                                                    |
| -------------------------------------------- | --------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------- |
| Official WhatsApp Business Platform (API)    | Per message, plus GST | Yes                   | Later. Needs a Meta business account. News reports put it near ₹0.12 for a reminder and ₹0.86 for an offer |
| Unofficial "bulk WhatsApp" tools             | Often sold as free    | Yes                   | **Never.** WhatsApp forbids automated and bulk messages; the hostel's number can be banned                 |
| App prepares the text, owner shares to group | Free                  | One tap for the group | **Build.** Best for notices to everyone                                                                    |
| App opens one chat at a time, text filled in | Free                  | One tap per person    | **Build.** Best for personal messages such as dues                                                         |
| Broadcast list in the WhatsApp phone app     | Free                  | Made once by hand     | Help with it: the app copies the numbers. Reaches only people who **saved the hostel's number**            |
| Notifications from this website              | Free                  | Yes                   | Stage 7. The only way that is both free and automatic                                                      |

Notes:

- The rupee figures come from news reports. Meta's own page did not show them in
  the text that was read, so check the rate card before budgeting.
- A broadcast list holds up to 256 people. In some countries WhatsApp is also
  introducing a monthly limit on free broadcasts. This comes from a vendor's
  site quoting WhatsApp's help pages.
- Both link forms are documented by WhatsApp: `https://wa.me/<number>?text=…`
  opens one chat, and `https://wa.me/?text=…` lets the sender pick a chat or group.
- The app can never know whether a WhatsApp message was sent. It only knows the
  chat was opened. **Say "Opened", never "Sent".**

---

## 4. Decisions, with the default for each

Use the default unless the owner of this project says otherwise.

| #   | Question                                            | Default                                                                                                        |
| --- | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| D1  | Free for how long?                                  | **No end date**, with one switch in `/admin/billing` that can turn charging back on                            |
| D2  | Is a screenshot required?                           | **No.** The 12-digit UPI reference is required; the screenshot is optional                                     |
| D3  | Does a payment count before the hostel confirms it? | **No, never.** Screenshots are easily faked                                                                    |
| D4  | Who may confirm a payment?                          | Owner and staff, as with cash today. The record keeps the name                                                 |
| D5  | Who may change the UPI ID?                          | **Owner only.** Every change is recorded and emailed to the owner, since a changed ID would redirect the rent  |
| D6  | How long are screenshots kept?                      | 90 days after the decision, or until the resident is erased                                                    |
| D7  | Do late fees wait while a payment is waiting?       | **Yes, for up to 3 days** after it is reported, so a slow office does not cost the resident money              |
| D8  | Who marks staff attendance?                         | Owner: any past day. Staff: today and yesterday only. The sheet shows who marked it. Staff never see pay       |
| D9  | Does attendance change salaries?                    | **No.** It counts days; the owner decides the pay                                                              |
| D10 | Who may send messages to residents?                 | Owner and staff. Posting on the notice board stays with the owner                                              |
| D11 | May the resident's page show dues?                  | **Yes:** the resident's own dues only. Anyone holding the link can see them, so the wording on sharing changes |

---

## 5. Rules for all the work

### Safety

- The repository is **public**. Commit no secrets, real names or phone numbers.
- Never commit `.claude/` or `demo/`. Never skip the commit hooks. Never force-push.
- Never edit a migration that is already committed. Add new ones.
- Do not stop programs you did not start. Port 3000 may belong to another app;
  browser tests use port 3100.
- No new accounts and no paid services.

### Database

Read [database.md](database.md) first, and copy the style of
`supabase/migrations/20261224120000_visitors_mess.sql`.

- Every table has `hostel_id`, row-level security, a composite foreign key
  `(hostel_id, x_id)` to its parent, and the trigger
  `private.require_account_can_write()`.
- Members: `hostel_id in (select private.user_hostel_ids())`. Owner only:
  `private.user_owned_hostel_ids()`.
- Functions that change several rows live in `private` as `security definer` with
  `set search_path = ''`, and begin with `private.require_hostel_member(...)` or
  `private.require_owned_hostel(...)`. A thin SQL wrapper in `public` calls them.
  Revoke from `public, anon, authenticated`, then grant to who needs it.
- Business errors: `raise exception '…' using errcode = 'P0001', hint = 'some_key'`.
  The action turns the hint into plain words through its `RULES` map and
  `ruleFailure` (`src/lib/actions.ts`).
- Money is whole paise. "Today" is `private.today_ist()`.
- Inside a `security definer` function row-level security does **not** apply, and
  neither do guards that test `current_user = 'authenticated'`. For example,
  `private.payments_guard_insert` then no longer refuses a future date. Each such
  function must check these itself.
- Residents have no account. Their page calls `resident_home_*` functions with the
  service role, and the function checks the link on every call
  (`private.require_resident_link`). The service role also passes
  `require_account_can_write`, so check `private.account_can_write(...)` by hand.
- `tests/integration/schema-guards.test.ts` checks most of this.

### Every new table also needs

- [ ] a line in `public.export_hostel_data`: take the **latest** definition, add the line, and replace the whole function
- [ ] a decision on what happens when a resident is erased
- [ ] tests that another hostel, and a signed-out visitor, can neither read nor write it
- [ ] `npm run db:types`
- [ ] a line in the matching document in `docs/`

### Screens

- **Phone first.** Design at 375 px wide, then widen. Buttons are at least 44 px
  high on a phone. Nothing scrolls sideways.
- Reuse `src/components/ui` (`Button`, `Input`, `Textarea`, `Select`, `Modal`,
  `Alert`, `Badge`, `EmptyState`, `Pager`, `DayPicker`, `PhoneLink`, `CopyButton`,
  `Tile`, `PhoneCollapse`) and `PageHeader`.
- Forms use `useActionState`, `validateFormData`, `formSuccess` and `formFailure`,
  and keep what was typed when something fails.
- A new page inside the app must be added to `PROTECTED_PREFIXES` in
  `src/middleware.ts`, and to `NAV_ITEMS` in `src/components/shell/nav.ts` if it is
  a section of its own.
- Plain words. Each screen has loading, empty and error states.
- No accessibility violations (`AxeBuilder`, as in `tests/e2e/resident-home.spec.ts`).

### Checks after each stage

Run these one at a time. The database tests must never run beside a build or the
browser tests, and a dev server, a build and the browser tests share `.next`.

```powershell
npm run lint
npm run typecheck
npm run format:check
npm run test:unit
npm run db:lint
npm run test:db
```

`format:check` reports `demo/index.html`. That file is not part of the project.

---

## Stage 0: prepare

1. `git status` should show only `.claude/`, `demo/` and perhaps this file.
2. Create a branch from `feat/backlog-completion`: `feat/payments-messages-attendance`.
3. `npm run db:start`. Apply waiting migrations with `npx supabase migration up`.
   Do not use `db:reset` on a database whose data is wanted; it empties it.
4. Run the checks in section 5 once, so that any later failure is known to be new.

**Migration names.** The last one is `20261226090000_function_fixes.sql`. New names
must sort after it. Suggested, using the actual date:

| File                                   | Stage |
| -------------------------------------- | ----- |
| `20261227090000_free_for_all.sql`      | 1     |
| `20261227100000_upi_claims.sql`        | 2     |
| `20261227110000_resident_messages.sql` | 3     |
| `20261227120000_staff_attendance.sql`  | 4     |

---

## Stage 1: free for everyone

**Why first:** `private.account_can_write(owner)` turns false when the 14-day trial
ends. The owner can then read but not record anything.

### Database

- `alter table public.billing_settings add column free_for_all boolean not null default true;`
- `private.account_can_write`: return true when `free_for_all` is on. Otherwise keep
  the present rules exactly.
- `private.check_plan_limit` and `private.profiles_check_staff_limit`: no limit while it is on. Also
  read `invite_staff` and `plan_violations`, which use the same limits.
- `private.billing_run`: while it is on, send no trial or payment emails and move no
  subscription to another state. Read the whole function first.
- `private.account_state` and `billing_overview`: report "free", so screens show no
  countdown.
- `admin_save_billing_settings`: accept the switch. Keep the admin audit entry.

Suspending a hostel, closing an account and deleting data must work as before. The
switch affects payment only.

**Turning it off later:** trials that ran out during the free period would lock those
owners at once. When the switch goes from on to off, give every owner without a paid
plan a new trial of `trial_days` from that moment, in the same transaction.

### Screens

- `src/components/shell/AccountBanner.tsx`: no trial or payment banner while free.
- `src/app/(app)/settings/SettingsTabs.tsx`: hide "Billing". `/settings/billing` itself
  says "Hostel ERP is free at the moment. There is nothing to pay." and keeps any
  old invoices readable.
- `src/app/(admin)/admin/billing/page.tsx`: the switch, saying what turning it off does.
- Look for the words "trial", "₹" and "plan" in `src/app/page.tsx`, the sign-up and
  onboarding pages, and `/legal/*`. Do not promise "free forever". Say "free at the moment".

### Tests

- Trial ended long ago and switch on: can write, has no plan limits, gets no billing email.
- Switch off: every existing billing test passes. Those tests must turn the switch
  off in their setup and put it back. Database tests run in one shared database, so
  check that no other test file depends on it at the same time.
- Switching off gives a fresh trial, and a paid plan is unchanged.
- An owner cannot change the switch. A platform admin can.

**Done when:** a hostel whose trial ended a year ago can record a payment, and no
owner page mentions a price or a trial.

---

## Stage 2: UPI payments with screenshot proof

### How it works

1. The owner enters the hostel's UPI ID once.
2. The resident opens their page and taps **Rent**. They see what they owe and tap
   **Pay by UPI**, scan the QR code, or copy the UPI ID. The money goes straight to
   the hostel's bank. This app never touches it.
3. The resident returns, types the 12-digit UPI reference and, if they like, adds the
   screenshot.
4. The hostel sees it under **UPI payments to confirm**, looks at the bank or UPI app, and
   taps **Received** or **Not received**.
5. Only "Received" makes a payment and a receipt number, exactly as if staff had typed
   it in.

A web page cannot find out whether a UPI payment went through without a paid gateway.
That is why step 4 exists. Razorpay (`/settings/payments`) stays as the automatic,
paid choice.

### Database: `…_upi_claims.sql`

**`public.upi_accounts`**, one per hostel

| Column            | Rule                                                                            |
| ----------------- | ------------------------------------------------------------------------------- |
| `hostel_id`       | primary key, references `hostels`, cascade                                      |
| `vpa`             | text, `^[A-Za-z0-9._-]{2,256}@[A-Za-z][A-Za-z0-9]{1,63}$`, stored in lower case |
| `payee_name`      | text, 1–60. The name that UPI apps show                                         |
| `enabled`         | boolean, default true                                                           |
| `updated_by_name` | text                                                                            |
| `updated_at`      | timestamptz                                                                     |

Members read. Nobody writes directly; only `private.set_upi_account` does.

**`public.upi_account_changes`**, a history that is never changed: `id`, `hostel_id`,
`old_vpa`, `new_vpa`, `action` (`added`, `changed`, `turned_on`, `turned_off`), `changed_by`,
`changed_by_name`, `created_at`. Only the owner reads it.

**`public.upi_claims`**, "I have paid"

| Column                                        | Rule                                                                     |
| --------------------------------------------- | ------------------------------------------------------------------------ |
| `id`                                          | uuid                                                                     |
| `hostel_id`                                   | required                                                                 |
| `resident_id`                                 | composite foreign key to `residents(hostel_id, id)`, cascade             |
| `amount`                                      | integer paise, > 0                                                       |
| `paid_on`                                     | date                                                                     |
| `reference`                                   | text, `^[0-9]{12}$`                                                      |
| `vpa`                                         | the UPI ID shown at that moment, so a later change cannot confuse anyone |
| `proof_path`                                  | text, may be empty                                                       |
| `proof_sha256`                                | text, may be empty                                                       |
| `status`                                      | `waiting`, `confirmed`, `rejected`                                       |
| `decided_at`, `decided_by`, `decided_by_name` | set together, and only when the status is not `waiting`                  |
| `reject_reason`                               | 3–300 characters, required when rejected                                 |
| `payment_id`                                  | the payment made on confirmation; empty if it all became credit          |
| `created_at`                                  | timestamptz                                                              |

Indexes: `(hostel_id, created_at) where status = 'waiting'`, `(resident_id, created_at desc)`,
and unique `(hostel_id, reference) where status = 'waiting'`. Members read. Nobody
writes directly.

**Why a claim belongs to the resident and not to one invoice.** People pay two months
in one transfer, which has one reference. The claim can be up to everything they owe.
On confirmation the oldest open invoice is paid first, and `record_payment` already
passes any extra to the other open invoices and then to credit.

**`public.file_deletions`**: `id`, `bucket`, `path`, `created_at`, `attempts`. Row-level
security on, no policies, service role only. Files in Supabase Storage must be
removed through the Storage API, not by SQL, so the database queues them here and the
daily job deletes them. It has no `hostel_id`, because rows must outlive the hostel's data.

**Storage bucket `payment-proofs`**: private, 5 MB, `image/jpeg`, `image/png`, `image/webp`.
Path: `<hostel_id>/<claim_id>/<uuid>.<ext>`. One read policy for members, written like
`private.complaint_file_allowed`. No upload policy; only the server writes.

### Functions

| Function                                                           | Who           | What                                                                            |
| ------------------------------------------------------------------ | ------------- | ------------------------------------------------------------------------------- |
| `set_upi_account(p_hostel_id, p_vpa, p_payee_name, p_enabled)`     | owner         | Saves, writes the history, emails the owner through `private.queue_owner_email` |
| `resident_home_claim(p_token, p_amount, p_paid_on, p_reference)`   | service role  | Makes a claim and returns `{id, hostel_id}`                                     |
| `resident_home_claim_proof(p_token, p_claim_id, p_path, p_sha256)` | service role  | Adds the screenshot, once, while the claim is waiting                           |
| `confirm_upi_claim(p_claim_id, p_amount, p_paid_on, p_reference)`  | owner, staff  | Makes the payment                                                               |
| `reject_upi_claim(p_claim_id, p_reason)`                           | owner, staff  | Rejects with a reason the resident will read                                    |
| `private.purge_payment_proofs()`                                   | daily pg_cron | Queues screenshots 90 days after the decision, and clears `proof_path`          |

The email needs a new kind, `upi_changed`, in the `email_outbox_kind_valid` check. The
body shows the old and new ID, who changed it and when, and "If this was not you, turn
UPI off and change your password." Emails leave only once an email provider is set up;
the history on the settings page works at once.

**`resident_home_claim` checks, in this order:**

1. `private.require_resident_link(p_token, false)`. Rent must work even when complaints are turned off.
2. `private.account_can_write(owner)`, and the UPI account exists and is enabled.
3. Lock: `pg_advisory_xact_lock(hashtextextended('upi_claims:' || resident_id, 0))`, then
   one on the hostel and reference, so that two taps cannot both pass.
4. `paid_on` is not in the future and not more than 30 days ago.
5. The amount is at least ₹1 and at most: everything owed (`sum(balance - pending_cheques)` over issued
   invoices) minus this resident's other waiting claims.
6. The reference is not already used in this hostel by a waiting claim, a confirmed
   claim whose payment is not void, or a live `payments` or `resident_credit` row.
7. At most 5 claims per resident in a day.

**`confirm_upi_claim`, sketch:**

```sql
create or replace function private.confirm_upi_claim(
  p_claim_id uuid, p_amount integer, p_paid_on date, p_reference text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  claim public.upi_claims%rowtype;
  target uuid;
  result jsonb;
begin
  select * into claim from public.upi_claims c where c.id = p_claim_id for update;
  -- The same answer for "not yours" and "not there".
  perform private.require_hostel_member(claim.hostel_id);
  if claim.status <> 'waiting' then
    raise exception 'Already decided' using errcode = 'P0001', hint = 'claim_decided';
  end if;
  -- A definer function skips the guards on dates and amounts: check them here.
  -- 1. p_paid_on not in the future  2. p_amount > 0  3. p_reference is 12 digits
  -- 4. a corrected reference is not used elsewhere

  select b.id into target from public.invoice_balances b
   where b.resident_id = claim.resident_id and b.hostel_id = claim.hostel_id
     and b.status = 'issued' and b.balance - b.pending_cheques > 0
   order by b.due_date, b.created_at limit 1;

  if target is null then
    -- Paid some other way in the meantime. The money did arrive, so keep it as credit.
    perform private.receive_credit(claim.resident_id, p_amount, p_paid_on, 'upi',
                                   p_reference, 'Paid by UPI from the resident''s page');
    result := jsonb_build_object('payment_id', null, 'to_invoice', 0, 'extra', p_amount);
  else
    result := public.record_payment(target, p_amount, p_paid_on, 'upi', p_reference);
  end if;

  update public.upi_claims
     set status = 'confirmed', amount = p_amount, paid_on = p_paid_on, reference = p_reference,
         decided_at = now(), decided_by = auth.uid(), decided_by_name = private.actor_name(),
         payment_id = (result ->> 'payment_id')::uuid
   where id = claim.id;
  return result;
end $$;
```

Check while building it:

- `payments.recorded_by` defaults to `auth.uid()`. That still works inside a definer
  function, but test that the right name is on the receipt.
- `record_payment` takes a lock per invoice. Confirming while someone records cash on
  the same invoice must not pay it twice; any extra becomes credit.
- `payments_notify` queues the receipt SMS by itself. Do not add a second one.

**Changes to existing functions**

- `private.resident_home`: add `rent`:

  ```text
  { upi: { vpa, payee_name } | null,
    owed, waiting,                        -- totals in paise
    invoices: [{ number, kind, period_month, due_date, open, overdue }],
    claims:   [{ id, amount, paid_on, reference_last4, status, reject_reason,
                 receipt_number, created_at }] }   -- the last 10
  ```

  Only the last 4 digits of a reference go to the page. No phone number, and nobody
  else's details.

- `private.queue_fee_reminders`: skip a resident whose waiting claims cover what they owe.
- `private.apply_late_fees`: skip an invoice while its resident has a waiting claim made
  in the last 3 days (D7). Once it is rejected or 3 days old, the fee applies as before.
- `private.residents_erase_home`: put the screenshot paths in `file_deletions`, then delete
  the resident's claims. The payment itself stays, as the law on accounts needs.
- `export_hostel_data`: add `upi_account`, `upi_account_changes`, `upi_claims`.
- Read `private.admin_complete_closure`. If it erases a hostel's files, include this bucket. If it leaves files behind, queue the screenshots.

### The daily job

`src/app/api/cron/outbox/route.ts` runs once a day (`vercel.json`). Add
`src/lib/outbox/files.ts` with `deleteQueuedFiles()`: take up to 200 rows, remove the
files, delete the rows that worked, and add 1 to `attempts` for the rest. A failure
here must not stop the messages, and the other way round. The report gains `files: { deleted, failed }`.

### Code: new folder `src/features/upi/`

| File                            | Contents                                                                                              |
| ------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `link.ts`                       | `upiLink({ vpa, name, amountPaise, note })`. Pure, with unit tests                                    |
| `schemas.ts`                    | `upiAccountSchema`, `claimSchema`, `confirmClaimSchema`, `rejectClaimSchema`                          |
| `proof.ts`                      | Check one image with `checkComplaintFile(bytes, { photosOnly: true })`, hash it, store it             |
| `queries.ts`                    | `getUpiAccount`, `getUpiChanges`, `getClaims(supabase, hostelId, filter, page)`, `countWaitingClaims` |
| `actions.ts`                    | `saveUpiAccount`, `confirmClaim`, `rejectClaim`, for owner and staff                                  |
| `resident-actions.ts`           | `claimPayment`, for the resident's page                                                               |
| `components/UpiAccountForm.tsx` | Settings form with the ₹1 test code                                                                   |
| `components/ClaimList.tsx`      | The list, and the two dialogs                                                                         |
| `components/RentPanel.tsx`      | The resident's side                                                                                   |

**The UPI link**

```text
upi://pay?pa=<vpa>&pn=<name>&am=<rupees, 2 decimals>&cu=INR&tn=<note>
```

- Encode every value with `encodeURIComponent`. `URLSearchParams` writes spaces as `+`, which
  some apps then show.
- The note is `Rent room 101 bed A`: letters, digits and spaces only, 50 at most. No name.
- Add no merchant fields (`mc`, `tr`, `mode`, `sign`). They belong to registered merchants, and wrong
  values cause refusals.
- Amount from paise with integer arithmetic: `800000` becomes `8000.00`.

**`claimPayment`:** check that the token is well formed (`isResidentToken`), check the fields, and check
the image **before** saving anything. Then call `resident_home_claim`, then store the image,
then `resident_home_claim_proof`. If storing the image fails, the claim stays and the resident reads
"We saved your payment details, but the screenshot did not upload." On success, redirect to
`?view=rent&sent=1` so that refreshing does not send it twice.

### Screens

**Resident: `/home/<token>?view=rent`**

Add `rent` to `VIEWS`, and make it the **first** tile in `MainMenu`. Its detail line is one
of: `₹8,000 due 5 Jan`, `₹8,000 overdue`, `Waiting for the hostel to confirm`, `Nothing to pay`.

```text
┌──────────────────────────────┐
│ ‹ Main menu                  │
│ You owe                      │
│ ₹8,000                       │
│ January rent      ₹8,000     │
│ due 5 January                │
├──────────────────────────────┤
│ 1. Pay the hostel            │
│ [       Pay by UPI         ] │  only on a phone
│ Pay to: SUNRISE PG           │
│ sunrise@okaxis  [Copy UPI ID]│
│ ▸ Pay from another phone     │  shows the QR code
├──────────────────────────────┤
│ 2. Tell the hostel you paid  │
│ Amount paid      [ 8000    ] │
│ Paid on          [ today   ] │
│ UPI reference    [ 12 digits]│
│   In your UPI app, open the  │
│   payment. It may be called  │
│   UTR or UPI transaction ID. │
│ Screenshot (optional) [Add]  │
│ [        I have paid       ] │
├──────────────────────────────┤
│ Your payments                │
│ ₹8,000 · 3 Jan   Waiting     │
│ ₹8,000 · 4 Dec   Received    │
│                  RCT/26-27/… │
└──────────────────────────────┘
```

- Warn beside the button: "Check that the name in your UPI app is SUNRISE PG before you pay."
- The reference box uses `inputMode="numeric"` and `autoComplete="off"`. Remove spaces before checking.
- The screenshot box has **no** `capture` attribute, so the phone opens the gallery. Shrink it with
  `shrinkInputFiles`. The limit for a form is 4 MB (`FORM_FILE_MAX_BYTES`), because Vercel refuses
  larger requests.
- On a computer show the QR code straight away and hide "Pay by UPI".
- No UPI ID set up: show the dues and "Ask the hostel office how to pay."
- While a claim covers everything owed, replace step 2 with "Waiting for the hostel to
  confirm", so that nobody pays twice.
- Not received: show the reason in full, and the form again.

**Owner: `/settings/payments`**

A first section, "UPI to your own account", above Razorpay: UPI ID, name, on/off, the ₹1
test code with "Scan this with your own phone and check that the right name appears", and the
history. Staff see it without the form. State there: "Use a business UPI ID if you have
one. Some apps refuse a pre-filled payment to a personal ID."

**Owner and staff: `/fees/upi`**, titled "UPI payments to confirm"

- Link from `/fees`, beside cheques and online, with the count.
- Filters: Waiting (default, oldest first), Received, Not received. Use `Pager`.
- Each card: name, room, amount, date paid, **full reference with a copy button**, how long ago
  it was sent, and the screenshot as a small picture that opens large. The picture uses a signed link that lasts
  a few minutes, made on the server after the page has checked membership.
- A fixed note at the top: "**Check your bank or UPI app first.** A screenshot can be faked."
- Flags in red: "This screenshot was sent before" (same `proof_sha256` on another claim) and
  "Paid to an old UPI ID" (the claim's `vpa` is not the current one).
- **Received** opens a dialog with amount, date and reference filled in and editable. It says what
  will happen: "₹8,000 will be recorded for Meera Iyer."
- **Not received** needs a reason. Offer: "The money has not reached our account", "The amount is
  different", "The reference is wrong".

**Also show the waiting amount** on `/fees/[id]` and in `PaymentDialog.tsx`: "₹8,000 by UPI is
waiting to be confirmed", with a link. This stops staff recording the same money by hand.

### Awkward cases, all of which need a test or a stated answer

| Case                                         | What happens                                                               |
| -------------------------------------------- | -------------------------------------------------------------------------- |
| "I have paid" tapped twice                   | One claim; the second is refused as a repeated reference                   |
| Two staff confirm at the same moment         | One payment; the other reads "Already decided"                             |
| Staff already typed the payment in           | The resident reads "This payment is already recorded"                      |
| Invoice voided or paid by cash while waiting | On confirmation the money goes to the next open invoice, or credit         |
| A cheque is pending on the invoice           | It is not counted as owed, as today                                        |
| Paid less than owed                          | Allowed. The rest stays owed                                               |
| The bank shows another amount                | Staff correct the amount when confirming                                   |
| Confirmed by mistake                         | The owner voids the payment as today. The reference can then be used again |
| The resident leaves with a claim waiting     | Their link stops, but the claim stays on the list and can be decided       |
| The resident left still owing money          | Their link no longer works. Staff record the payment by hand, as today     |
| The link is replaced while the page is open  | "This link no longer works. Ask the hostel for a new one."                 |
| UPI is turned off while the page is open     | "The hostel is not taking UPI here now." Nothing is saved                  |
| Not an image, or an image over 4 MB          | A plain message, before anything is saved                                  |

### Tests

- **Unit** `tests/unit/upi.test.ts`: link encoding, amounts, a note with symbols, valid and invalid
  UPI IDs, a reference with spaces.
- **Database** `tests/integration/upi-claims.test.ts`: every check in `resident_home_claim`; two
  claims at once; two confirmations at once; two months in one transfer; every relevant case
  above; staff cannot change the UPI ID; another hostel can see and do nothing;
  a signed-in user cannot call the `resident_home_*` functions; late fees and reminders wait, then resume;
  erasure and the 90-day clean-up queue the file; the export has the new data;
  **"collected" on the dashboard does not move until confirmation.**
- **Browser** `tests/e2e/upi.spec.ts`, desktop and phone: the owner sets the ID, the resident sends a
  claim with a picture, staff confirm it, and the resident sees the receipt number. Then
  a rejection with its reason. Run the accessibility check on all three pages.

**Done when:** those tests pass, and no path makes a payment without a person
tapping Received.

---

## Stage 3: messages to residents

### What it does

`/messages`, titled "Message residents": write once, choose who, then send for free by
hand.

**Step 1: write**

- Ready-made texts: Fee reminder, Water or power cut, Holiday, **Send everyone their page link**, Blank.
- Placeholders: `{name}` (first name), `{room}`, `{amount}` (what they owe), `{hostel}`, `{link}` (their own page).
- A preview filled in for the first person chosen. Limit: 1,000 characters.

**"Send everyone their page link" matters most.** Stage 2 only helps residents who have their
link, and today links are made one resident at a time. `{link}` makes any missing ones.

**Step 2: who**

Everyone with a bed · one floor · one room · those who owe money · those who are overdue. Show the
count, and how many have no phone number.

**Step 3: how**

| Button                                 | When                                      | What it does                                                            |
| -------------------------------------- | ----------------------------------------- | ----------------------------------------------------------------------- |
| **Share to WhatsApp group**            | Only when the text has no placeholders    | Opens `https://wa.me/?text=…`; the person picks the group               |
| **Send one by one**                    | Always                                    | Opens the list below                                                    |
| **Post on the notice board**           | Owner only, and only without placeholders | Takes the text to `/notices`, filled in, to check and post              |
| **Copy text** · **Copy phone numbers** | Always                                    | For a broadcast list. Says that only people who saved the number get it |

If the text has a personal placeholder, or the choice is "those who owe", **hide the group button** and
say why: "This message is personal, so it cannot go to a group." Never show who owes money to others.

**Send one by one: `/messages/<id>`**

```text
┌──────────────────────────────┐
│ Fee reminder     12 of 40    │
│ ▓▓▓▓▓░░░░░░░░░░              │
│ Next: Meera Iyer, room 101   │
│ [      Open WhatsApp       ] │
│ [Skip]                       │
├──────────────────────────────┤
│ Arun K, 102        ✓ Opened  │
│ Devi S, 103        No number │
└──────────────────────────────┘
```

- One tap opens the chat with the text filled in. Coming back shows the next person. Progress is saved, so
  it can be continued later, or by someone else.
- The link is a plain `<a target="_blank">`. Phones block windows opened by code. Marking it as opened runs beside it and must not delay it.
- Someone who paid since the message was written is marked "Paid since" and skipped by default.
- Advice at the top: "Send only to your own residents, and stop if someone asks you to. WhatsApp can
  restrict numbers that people report."

### Database: `…_resident_messages.sql`

- `resident_messages`: `id`, `hostel_id`, `title` (1–80), `body` (1–1000), `audience` (`everyone`, `floor`, `room`, `owing`, `overdue`),
  `audience_value`, `created_by_name`, `created_at`.
- `resident_message_recipients`: `hostel_id`, `message_id`, `resident_id`, `opened_at`, `opened_by_name`, `skipped_at`; primary key
  `(message_id, resident_id)`.
- Members read. Writes go through functions only.
- Phone numbers and amounts are **not** copied into these tables. They are read when the list is
  shown, so they are current and nothing is left behind after erasure.

| Function                                                                     | What                                                                                                                         |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `message_audience(p_hostel_id, p_audience, p_value)`                         | Who would get it: name, room, whether there is a phone, owed                                                                 |
| `create_resident_message(p_hostel_id, p_title, p_body, p_audience, p_value)` | Saves the message and its people. If the body has `{link}`, makes missing links with `private.make_resident_link(id, false)` |
| `resident_message_sheet(p_message_id)`                                       | The list, with phone, amount and link as they are now                                                                        |
| `mark_message_recipient(p_message_id, p_resident_id, p_state)`               | `opened`, `skipped`, `undo`                                                                                                  |
| `private.purge_resident_messages()`                                          | Daily: deletes messages older than 90 days                                                                                   |

`make_resident_link(…, false)` must never replace a link that works. Residents would lose their
page. Test this.

"Owed" is `balance - pending_cheques`, less waiting UPI claims if stage 2 is built. People
with status `active` or `notice` and a bed today count as "everyone".

Erasure: delete the resident's recipient rows. Export: add both tables.

### Code

- New `src/features/resident-messages/`: `render.ts` (`renderMessage(body, person)` and `usesPersonalFields(body)`, both pure),
  `templates.ts`, `schemas.ts`, `queries.ts`, `actions.ts`, `components/`. The existing
  `src/features/messages/` is SMS settings; leave it alone.
- `src/lib/whatsapp.ts`: `whatsappLink(text, phone?)`. Replace the four hand-written `wa.me` links in
  `ComplaintActions.tsx`, `OnlinePaymentForms.tsx`, `HomeForms.tsx` and `StaffForms.tsx`.
- Pages `src/app/(app)/messages/page.tsx` (write, and the last 20 messages) and `messages/[id]/page.tsx`.
- `NAV_ITEMS`: "Message residents" → `/messages`, after "Notice board". Add `/messages` to `PROTECTED_PREFIXES`.
- `/notices`: accept the text from the messages page. Pass the message **id** in the address, not the text.

### Tests

- **Unit**: placeholders; an unknown placeholder is an error naming it; a name containing `{amount}` is not filled in twice;
  line breaks, `&`, `#`, emoji and Telugu or Hindi survive the link; a long text.
- **Database**: each audience; people who left are excluded; missing links are made and existing ones kept; staff can use it; another hostel
  cannot; erasure and the 90-day clean-up.
- **Browser**: write, choose "those who owe", check that the group button is hidden, open one, and see the
  progress after a reload. Check the link's address only. **Never load WhatsApp in a test.**

**Done when:** a 40-person reminder can be worked through on a phone with one tap in this app per
person, and nobody's dues can be sent to a group by accident.

---

## Stage 4: staff attendance

Uses the people in **Settings → Staff → staff records** (`public.staff_records`): cooks and cleaners need
no sign-in.

### Database: `…_staff_attendance.sql`

**`public.staff_attendance`**

| Column                         | Rule                                                             |
| ------------------------------ | ---------------------------------------------------------------- |
| `hostel_id`, `staff_record_id` | composite foreign key to `staff_records(hostel_id, id)`, cascade |
| `day`                          | date                                                             |
| `status`                       | `present`, `half_day`, `absent`, `leave`, `week_off`             |
| `note`                         | may be empty, up to 200                                          |
| `marked_by_name`, `marked_at`  | who and when                                                     |

Primary key `(staff_record_id, day)`; index `(hostel_id, day)`. Row-level security: the **owner** reads.
Staff read only through the function below, because `staff_records` holds salaries.

| Function                                             | Who          | What                                                                                         |
| ---------------------------------------------------- | ------------ | -------------------------------------------------------------------------------------------- |
| `staff_attendance_sheet(p_hostel_id, p_day)`         | owner, staff | id, name, job, status, note, who marked it. **No phone, pay or notes from the staff record** |
| `mark_staff_attendance(p_hostel_id, p_day, p_marks)` | owner, staff | `p_marks` is `{ "<id>": { "status": "present", "note": null } }`                             |
| `staff_attendance_month(p_hostel_id, p_month)`       | owner        | Per person: days of each kind, days not marked, and a list of the days                       |

Rules, all enforced in the database:

- Only people employed that day: `joined_on <= day` and (`left_on is null` or `left_on >= day`).
- No future days. Staff may mark today and yesterday only. The owner may mark any past day.
- An unknown id in `p_marks` is refused, not silently ignored.
- "Not marked" is its own thing. It is never counted as present or absent.
- If the owner moves `joined_on` or `left_on`, marks outside the dates stay stored but are not counted.

Export: add `staff_attendance`. Residents are not involved, so erasure does not change.

### Screens

**`/staff-attendance`**, titled "Staff attendance", for owner and staff. Copy `RollCallForm` in
`src/features/mess/components/MessForms.tsx` and the page `src/app/(app)/attendance/page.tsx`.

- `DayPicker` at the top. Staff can go back one day.
- One row per person: name, job, then the choices **Present · Half day · Absent · Leave · Week off**.
  Five do not fit across a phone, so use a grid of 3 and 2, each at least 44 px high.
- Choices start **empty** unless already marked, with a button "Mark everyone else present". The night
  roll call starts on "Present"; here a save by mistake would affect someone's pay.
- An optional note behind "Add a note". Save stays in view at the bottom. Show "Marked by Suresh, 9:12 am".
- Nobody on the list: the owner gets "Add your staff first" with a link to `/settings/staff`. Staff get "Ask the owner to add the
  staff list."

**`/staff-attendance/month?month=2026-12`**, owner only

- Phone: one card per person: "24 present · 1 half day · 2 absent · 4 week off", "3 days not marked"
  in amber, and the days when opened.
- Computer: a table with one column per day, using letters (P, H, A, L, W) and words for screen readers. Never colour alone.
- **Download CSV** through `src/app/(app)/staff-attendance/export/route.ts`. Copy the approach of `src/app/(app)/reports/export/route.ts`,
  including its protection against spreadsheet formulas in names.
- A line under the table: "This counts days. It does not change anyone's pay."

**Where else**

- `NAV_ITEMS`: "Staff attendance" → `/staff-attendance`, after "Night roll call". Add it to `PROTECTED_PREFIXES`; the existing
  `/attendance` entry does not cover it.
- `/settings/staff`: a link to this month.
- Expenses: beside a salary, the owner sees that person's day counts for the month. Information only.

### Code

New `src/features/staff-attendance/`: `options.ts`, `queries.ts`, `actions.ts`, `summary.ts` (counting, pure), `components/`.
Job names come from `STAFF_JOB_LABELS` in `src/features/staff/options.ts`.

### Tests

- **Unit**: counts for a month in which someone joined or left; February; unmarked days; future days of this month are not "unmarked".
- **Database**: each rule above; staff receive no pay or phone from any function; staff cannot open the month; another hostel
  can do nothing; two people saving at once.
- **Browser**: the owner marks a day, staff see it and cannot open the month, and the CSV downloads.

**Done when:** a warden can mark ten people on a phone in under a minute, and the owner can download the month.

---

## Stage 5: dashboard, beds and complaints

**Check first, change only if wrong.** On a phone and a computer:

- The bed counts on `/dashboard`, `/occupancy` and `/rooms` agree after someone moves in, moves room and moves out.
- A complaint from a resident's page, and one from the room QR code, both reach `/complaints` and the dashboard count.

**Then add "Needs you today"** at the top of the dashboard, above "Beds today". It lists only
things that are waiting. When there are none, one line says "Nothing is waiting."

| Line                                | Counts                                            | Goes to                 |
| ----------------------------------- | ------------------------------------------------- | ----------------------- |
| "3 UPI payments to confirm"         | `upi_claims` waiting                              | `/fees/upi`             |
| "2 new complaints"                  | `complaint_list` with status `open` or `reopened` | `/complaints`, filtered |
| "1 complaint past its target"       | already in `getComplaintCounts`                   | `/complaints?overdue=1` |
| "4 questions from residents"        | `resident_queries` without an answer              | `/questions`            |
| "Staff attendance not marked today" | someone is employed today and nobody is marked    | `/staff-attendance`     |

- New `AttentionSection` in `src/features/dashboard/components/Sections.tsx` with its own `Suspense` and skeleton. Run the counts together.
- Under "new complaints" show the newest three: title, room, how long ago.
- Keep the existing `ComplaintsPanel` further down.
- "Quick actions" on a phone: change "New complaint" to "Message residents".
- If the filter for new complaints does not exist on `/complaints`, add it, so the number on the dashboard matches the list it opens.

**Tests:** each line appears and disappears; the count equals the list; staff see what they may act on; a hostel
with nothing waiting shows the one line.

**Done when:** an owner opening the app at breakfast sees what needs doing without scrolling, on a 375 px screen.

---

## Stage 6: documents and full checks

### Documents

| File                                                 | Change                                                                                                                        |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `docs/online-payments.md`                            | UPI to the hostel's own account: how it works, why a person confirms, fraud, limits                                           |
| `docs/resident-home.md`                              | The Rent section. It now says the page shows no fees; correct this, and what holding the link means                           |
| `docs/messages.md`                                   | Messages by hand, what is free, why no bulk tool                                                                              |
| `docs/operations.md`                                 | Staff attendance; two rows in the table                                                                                       |
| `docs/billing.md`, `docs/pricing.md`                 | The free switch, and what turning it off does                                                                                 |
| `docs/data-protection.md`                            | Screenshots, 90 days, erasure, export                                                                                         |
| `docs/database.md`, `docs/REPOSITORY_GUIDE.md`       | New tables, migrations and daily jobs                                                                                         |
| `src/app/legal/residents/page.tsx`                   | Payment screenshots and references. Then change `RESIDENT_NOTICE_VERSION` in `src/lib/legal.ts`, so residents are asked again |
| `src/app/(app)/residents/[id]` "Resident's own page" | Say that the link also shows what they owe                                                                                    |
| `scripts/seed.mts`                                   | A UPI ID, two claims waiting, one message, and a month of staff attendance for the demo hostel                                |

Then set this file's first paragraph to say what was built, or delete the file.

### Full checks

1. The six checks in section 5.
2. `npm run db:types` changes nothing.
3. All migrations apply from nothing. Use a separate throw-away database, not the one with data in it.
4. Build and browser tests, with every dev server for this project stopped:

   ```powershell
   $env:NEXT_PUBLIC_SITE_URL = "http://localhost:3100"
   ```

   ```powershell
   npm run build
   ```

   ```powershell
   npm run test:e2e
   ```

5. `npm audit` reports nothing new, and the changes contain no secrets.
6. Look at each new page at 375 px and at 1280 px, in the browser, not only in tests.

---

## Stage 7, optional: free phone notifications

**Done on 29 December 2026**, for owners and staff too, with rent reminders. See [notifications.md](notifications.md).

Do this only after residents are using their pages. It is the one free way to reach everyone
automatically.

- **How:** the browser's own notifications ("web push"). A resident taps "Turn on notifications" on their
  page. New notices, answers, complaint updates and "payment received" then appear on the phone, even when the page is closed.
- **Cost:** none, and no account. It needs one pair of keys that the project makes for itself.
- **Limits:** each person must agree once. On an iPhone the page must first be added to the Home Screen.
  Some Android phones delay notifications to save battery. So it adds to WhatsApp; it does not replace it.

Outline:

1. Add the package `web-push`, after checking its version and `npm audit`. Keys go in `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and
   `VAPID_SUBJECT`; add empty entries to `.env.example`. With no keys the feature stays hidden.
2. A service worker, `public/sw.js` (there is no `public` folder yet), that shows a notification and opens the page on
   a tap. **It must store no pages:** they hold personal data.
3. Each resident page needs its own manifest, `/home/<token>/manifest.webmanifest`. Otherwise the Home Screen icon opens the
   hostel's sign-in instead (`src/app/manifest.ts`).
4. Table `push_subscriptions`: resident, address, keys, created, last used. Service role only. Deleted on erasure, when the link is
   replaced, when the resident leaves, or when the phone's service answers 404 or 410.
5. The address comes from the browser, so the server must send only to the known push services over `https`. Otherwise someone could make the server call any
   address.
6. No amounts, names or complaint details in the notification, because it shows on a locked screen: "New notice from
   Sunrise PG".
7. Send after the notice is saved, 20 at a time. A failure must never stop the notice from being posted.
8. Later, the same for owners: a new complaint, or a payment to confirm.

---

## Stage 8, future goal: private messages to the owner, with translation

Added at the owner's request on 26 December 2026. **Do not build it with stages 0 to 6.** It has two
parts. Part A is useful without part B, so build A first.

### Part A: a private message to the owner

**Done on 29 December 2026, and taken off the screens on 2 January 2027**, because the owner and the office are the
same for now. See [REMOVED_FEATURES_FOR_THE_FUTURE.md](../REMOVED_FEATURES_FOR_THE_FUTURE.md).

**What exists.** On their page a resident can already use **Questions**, and the answer appears there. But every
staff member can read those questions, there is one question and one answer, and there are no photos. So
it does not suit "the warden is rude to me" or "I have a health problem".

**What to add.** "Message the owner" on the resident's page: a private conversation about anything.

- The resident chooses who reads it: **Hostel office** (as today) or **Only the owner**. Beside the second, say:
  "Staff cannot see this."
- Both sides can reply more than once, and a photo can be added. The owner can mark it as finished; a new
  message opens it again.
- The owner gets an **Inbox** with an unread count, and a line under "Needs you today" on the dashboard (stage 5).
  With stage 7, also a notification that says only "New private message", since it shows on a locked screen.
- If someone reports danger or abuse, the page also shows the emergency number 112, and says that the owner may not
  read the message straight away.
- It is private, **not anonymous**: the owner sees the name. Say so before the resident sends it.

**Database outline**

- `resident_threads`: hostel, resident, `audience` (`office` or `owner`), status, time of the last message, and when each side last read it.
- `resident_thread_messages`: thread, sender (`resident` or `hostel`), text (1–2,000), optional photo, name of the staff member, time.
- For `owner` threads, row-level security uses `private.user_owned_hostel_ids()`, so staff cannot read them in any way. Staff must
  not see even a count. The photo's storage policy follows the same rule.
- Residents go through new `resident_home_*` functions with the link check. Limit: 20 messages a day.
- Move the existing `resident_queries` into `office` threads, so there are not two places for the same thing. Do this in
  one migration, and keep every question and answer.
- Erasure deletes the conversations and photos. The export includes them. Residents are told in the privacy notice.
- Anyone holding the resident's link can read the conversation. Decide before building whether private messages also
  need a short PIN. **Default: yes**, a 4-digit PIN that the resident sets on first use, with a limit on wrong tries.

**Tests that matter most:** staff cannot read, count or open an `owner` message or its photo, by page, by function or by direct query; another resident and
another hostel cannot either; the old questions survive the move.

### Part B: translation on both sides

**Partly done on 29 December 2026.** The resident's page is in four languages, and browsers with their own translator
offer it for messages and notices. A translation service for every phone still needs an account.

**How it should feel.** Each person picks a language once. A resident writes in Hindi, and the owner reads it in Telugu. The owner replies in
Telugu, and the resident reads Hindi.

- The resident's language is kept with the resident; the owner's and each staff member's with their profile.
- Start with English, Hindi, Telugu, Tamil, Kannada, Malayalam, Bengali, Marathi and Odia, limited to what the chosen service supports.
- **Always keep the original.** Show the translation with "Translated from Hindi · Show original". A translation can be wrong, and
  the original is what the person really said.
- Never translate amounts, dates, room numbers, phone numbers, UPI IDs or links. Take them out before, and put them back after.
- If translation fails, show the original and "Could not translate". A message is never delayed or lost because of it.
- Save each translation, so that it is paid for once and reads the same each time.
- Use it next for complaints, notices, and messages to residents (stage 3).

The **words of the app itself** (buttons, headings) are a separate job. They need fixed translations checked by a person, not a machine
translating each time. Begin with the resident's page, because the most people use it.

**Which service**

| Choice                                  | Cost                                                                            | For                                     | Against                                                                                 |
| --------------------------------------- | ------------------------------------------------------------------------------- | --------------------------------------- | --------------------------------------------------------------------------------------- |
| The browser's own "Translate this page" | Free, works today                                                               | Nothing to build                        | Each person must turn it on. It may also change names and amounts                       |
| Chrome's built-in translator            | Free, and the text stays on the phone                                           | Best for privacy                        | Only newer Chrome on some devices. Hindi is listed; Telugu and Tamil were not confirmed |
| **Google Cloud Translation**            | First 500,000 characters a month free, then about $20 per million               | Works on every phone. Simple to connect | Needs a Google Cloud account with billing. Private messages leave the app               |
| Bhashini (Government of India)          | Not clear. A guide says free use is for trials, and live use needs an agreement | Made for Indian languages               | Approval first                                                                          |
| Sarvam AI                               | Paid, with credits for startups                                                 | Made for Indian languages               | Needs an account                                                                        |

**Default:** Google Cloud Translation, called from the server only, behind one small file (`src/lib/translate/provider.ts`, like
`src/lib/sms/provider.ts`), so that it can be replaced. With no key set, the translate buttons do not appear.

As a guide, 500,000 characters is about 2,500 messages of 200 characters each month, for **all hostels together**, when each is translated once. Set a daily limit per
hostel and a spending limit at Google, so that a surprise bill cannot happen.

**Privacy.** A private message may be about health, money or harassment, and translating it sends it to another company. So:

- Translate a private message only when the reader taps **Translate**, never by itself.
- Tell residents which company does it, in the privacy notice, and change `RESIDENT_NOTICE_VERSION`.
- Send only the text: no name, room or phone number. Keep the text out of the logs.

**Before building, try 30 real sentences** in each language, including Hindi and Telugu typed in English letters ("pani nahi aa raha"), because many people
write that way. Ask people who speak them to judge. If the results are poor, compare Bhashini and Sarvam.

**Done when:** a resident and an owner who share no language can settle a problem, each can see the original, and staff can see nothing of a private message.

---

## What only you can do

Software tests cannot cover these.

- [ ] **Pay ₹1 for real** from the resident's page, using Google Pay, PhonePe and Paytm, on an Android phone and an
      iPhone. For each, try the button, the QR code from another phone, and the copied ID. Note which ones refuse. If the
      button fails with your UPI ID but the QR code works, the button should be hidden for that hostel.
- [ ] Get a **business UPI ID** if you have only a personal one. Ask your bank or UPI app what it charges: news reports say that
      since 15 October 2026 a payment to a merchant above ₹2,000 costs the merchant 0.4%, at most ₹300, while small merchants
      receiving up to ₹1 lakh a month by QR code pay nothing.
- [ ] Send one message to a real WhatsApp group and one to a person.
- [ ] Ask one hostel owner to use it for a week. Watch whether they check the bank before tapping **Received**.
- [ ] Have someone who knows Indian data-protection law read the changed privacy notice.
- [ ] Put the app online, following [staging.md](staging.md). It needs hosting and database accounts. Until then only this computer can open it.

---

## Not in this plan

| Left out                                       | Why                                                                        |
| ---------------------------------------------- | -------------------------------------------------------------------------- |
| Reading the screenshot automatically           | It costs money, makes mistakes, and still cannot tell a fake               |
| Marking rent paid with no person checking      | Needs a payment gateway. Razorpay is already built for this                |
| Automatic WhatsApp or SMS                      | Needs paid accounts. SMS is ready once there is a provider                 |
| Staff checking in by phone, GPS or fingerprint | Easy to cheat, or needs hardware. Consider it once daily marking is in use |
| Working out salaries from attendance           | Rules differ from hostel to hostel. Ask real owners first                  |
| Play Store and App Store apps                  | Decided: web app only                                                      |

---

## Sources

Read on 25 and 26 December 2026. Items marked † were seen only as search summaries.

- WhatsApp: [Click to Chat links](https://faq.whatsapp.com/5913398998672934),
  [no bulk or automated messages](https://faq.whatsapp.com/5957850900902049/?locale=en_US),
  [Business Platform pricing](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing),
  [India prices from 1 October 2026, news report](https://www.goodreturns.in/news/whatsapp-business-new-rules-from-october-1-service-messages-to-become-chargeable-check-india-rates-1538179.html) †,
  [broadcast list limits, vendor's site](https://blueticks.co/blog/whatsapp-broadcast-limit)
- UPI charges: [YourStory](https://yourstory.com/2026/09/govt-sets-04-fee-on-upi-merchant-payments-above-rs-2000-caps-charge-at-rs-300) †,
  [Business Today](https://www.businesstoday.in/personal-finance/story/upi-mdr-rules-rs12-on-rs3000-rs200-on-rs50000-and-rs300-cap-on-rs75000-payments-check-faqs-555724-2026-09-15) †
- UPI links: [linking specification](https://www.labnol.org/files/linking.pdf) †,
  [Razorpay on UPI intent](https://razorpay.com/docs/payments/payment-gateway/s2s-integration/accept-payments-json-v2/upi-intent) †.
  No current official rule was found on when apps refuse a link to a personal UPI ID. That is why the ₹1 test matters.
- Translation: [Google Cloud Translation pricing](https://cloud.google.com/translate/pricing) †,
  [Chrome's built-in translator](https://developer.chrome.com/docs/ai/translate-on-device) †,
  [guide to using Bhashini](https://productgrowth.in/insights/ai-ml/bhashini-api-integration-guide-indian-languages/) †,
  [Sarvam AI startup programme](https://www.businesstoday.in/technology/news/story/sarvam-launches-startup-programme-offering-ai-credits-tools-to-boost-indias-developer-ecosystem-519295-2026-03-05) †

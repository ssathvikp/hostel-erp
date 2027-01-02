# Removed features for the future

Everything taken out of Hostel ERP at the owner's request, in one list, so it
can come back later. Newest first.

**Rule:** whenever something is removed, add it here in the same change: what
it was, why it went, what is left, and where the old code is.

**To bring something back:** name it from this list. Everything removed on
1 January 2027 is still in git at commit `be87fce`. To see an old file:

```sh
git show be87fce:<path>
```

Saved records were not deleted for any of these.

## 2 January 2027

### Residents agreeing to the privacy notice

- **What it was:** the resident's page asked them to agree to the privacy
  notice, showed when they had agreed, and let them withdraw.
- **Why:** the owner does not want it for now.
- **What is left:** the notice can still be read from Settings on their page.
  Past agreements and withdrawals are kept. To withdraw now, a resident asks the
  hostel office.
- **Bring it back before charging hostels or opening to many of them.** India's
  data protection law (the DPDP Act) generally expects consent. A lawyer should
  confirm what is needed.
- **Old code:** commit `dd3460b`, `PersonalData` in
  `src/app/home/[token]/page.tsx`, `ConsentForm` and `WithdrawConsentForm` in
  `src/features/resident-home/components/HomeForms.tsx`, `giveConsent` and
  `withdrawConsent` in `src/features/resident-home/actions.ts`

### "Skip" a meal

- **What it was:** a button beside each coming meal on the resident's page, to
  say they would not eat it.
- **Why:** the owner asked for it to go.
- **What is left:** the kitchen's head count on the Food page, which now counts
  everyone with a bed. Skips saved earlier still count until their day has passed.
- **Old code:** commit `dd3460b`, `WeekMenu` in
  `src/app/home/[token]/page.tsx`, `SkipMealForm` in
  `src/features/resident-home/components/HomeForms.tsx`, `skipMeal` in
  `src/features/resident-home/actions.ts`

### Private messages to only the owner

- **What it was:** a second conversation that staff could not read. The resident
  opened it with a 4-digit PIN, and the owner could remove a forgotten PIN. It
  also showed "Call 112" for someone in danger.
- **Why:** for now the owner and the office are the same.
- **What is left:** one conversation with the hostel office, which all staff can
  read. The owner can still read old private messages in the Inbox, under "Only
  you". Residents cannot open them any more.
- **Bring it back when** a hostel has staff that residents may need to complain
  about.
- **Old code:** commit `dd3460b`, `Messages` in
  `src/app/home/[token]/page.tsx`, `PinForm` and `ResetPinForm` in
  `src/features/conversations/components/ConversationForms.tsx`, `choosePin` and
  `enterPin` in `src/features/conversations/home-actions.ts`, and
  `src/app/(app)/inbox/[residentId]/page.tsx`

### "Also send it on WhatsApp"

- **What it was:** after a message was sent by the app, a list to send the same
  message again on WhatsApp, one person at a time.
- **Why:** confusing. It looked like a step you had to do, and it was slow.
- **What is left:** WhatsApp, one by one, only for a message that carries the
  link to each person's page, such as "Send everyone their page link". "Share to
  WhatsApp group" is still there for messages that are the same for everyone.
- **Old code:** commit `3839560`, `src/app/(app)/messages/[id]/page.tsx`

## 1 January 2027

### Front page

| Removed                                         | What it was                               | Old code (at `be87fce`)              |
| ----------------------------------------------- | ----------------------------------------- | ------------------------------------ |
| "Try it" diagram                                | A small bed board that visitors could tap | `src/features/welcome/DemoBoard.tsx` |
| "Beds taken", "Free" and "Rent overdue" figures | Three numbers above that diagram          | Same file                            |

### Dashboard

Old code: `src/features/dashboard/components/Sections.tsx`

| Removed                                        | What it was                                                                                                    | What is there now                                   |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| "Needs you today"                              | One list of UPI payments to confirm, complaints, replies, people leaving, beds to vacate, calls and attendance | "To Do & important info", with only complaints      |
| Collected, Billed, Outstanding and Overdue     | Four money figures                                                                                             | Paid (green), Pending (red) and a Partial line      |
| Security deposit sentence                      | "… in security deposits is held for residents. It is not counted as collected."                                | Nothing                                             |
| "Waiting for a worker" and "Past their target" | Two extra complaint counts                                                                                     | Weekly complaints: raised, in progress and finished |

### Fees

Old code: `src/app/(app)/fees/page.tsx`

| Removed                                      | What is there now                                                             |
| -------------------------------------------- | ----------------------------------------------------------------------------- |
| Electricity button                           | Settings, Fees, "Electricity readings"                                        |
| Online button                                | A link in Settings, Online payments                                           |
| Rates button                                 | Settings, Fees                                                                |
| Generate invoices, and "Apply late fees now" | Settings, Fees. A notice on Fees says when a month has not been billed        |
| "UPI to confirm" button                      | "Payments to confirm" at the top, with the screenshot                         |
| Having to type the UTR number                | Not needed. The screenshot is the proof                                       |
| Separate boxes for partly paid and overdue   | Only Pending and Paid, with a red "Partial pending" button on part-paid bills |
| Month filter and sorting                     | "Detailed info", with floor, room and payment status                          |

### Residents

Old code: `src/app/(app)/residents/[id]/page.tsx`, and the files named below.

| Removed                                    | What it was                                                  | Kept                                                            | Old file                                                              |
| ------------------------------------------ | ------------------------------------------------------------ | --------------------------------------------------------------- | --------------------------------------------------------------------- |
| Status                                     | Changing someone between active, notice, vacated and blocked | The status is still saved                                       | `src/features/residents/components/ResidentStatusControl.tsx`         |
| Leaving                                    | Recording a leaving notice on the resident's page            | Transfer and Vacate. Residents can still give notice themselves | `src/features/leaving/components/OfficeLeaving.tsx`                   |
| KYC and ID proof                           | The kind of ID, its last 4 digits and a copy                 | Records already saved                                           | `src/features/residents/components/IdProofUpload.tsx`                 |
| Privacy consent recorded by staff          | Staff noting that someone agreed                             | Past records. Residents are not asked either since 2 January    | `src/features/consent/`                                               |
| Credit and deposit                         | Taking a deposit or advance, and keeping or returning it     | A deposit already held can be settled when someone leaves       | `src/features/fees/components/MoneyForms.tsx`                         |
| Extra charges and discounts for one person | Adding a one-off charge or a discount                        | Settings, Fees, "Extra charges" shows and stops those waiting   | `src/features/fees/components/ResidentCharges.tsx`, `ChargeForms.tsx` |
| Complaints on the resident's page          | Their open complaints                                        | The Complaints page                                             | The page itself                                                       |
| Activity log                               | Every bed change with who made it and when                   | Allocation history                                              | The page itself                                                       |

### Complaints

Old code: `src/app/(app)/complaints/page.tsx`

| Removed                         | What it was                                                         | What is there now                                                         |
| ------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Filters                         | By status, category, priority, room, worker, age and past target    | None. Old file: `src/features/complaints/components/ComplaintFilters.tsx` |
| The table with its many columns | Priority, target, age and more for each complaint                   | A short list with one button, Finished                                    |
| Many statuses to choose from    | Open, assigned, in progress, on hold, resolved, closed and reopened | Two: In progress and Finished                                             |

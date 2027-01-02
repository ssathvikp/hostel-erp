# Running the hostel day to day (EP-12)

| Page                              | Who          | What it does                                                                       |
| --------------------------------- | ------------ | ---------------------------------------------------------------------------------- |
| Settings → Staff                  | Owner        | Sign-ins, invitations, and a record of everyone on the payroll                     |
| Expenses                          | Owner, staff | Money out, by category and date, with a CSV; the owner also sees what is left over |
| Visitors                          | Owner, staff | Who came, whom they visited, when they left                                        |
| Enquiries                         | Owner, staff | People asking about a bed, and the day to call each of them                        |
| Food                              | Owner, staff | Weekly menu, how many to cook for, who ate                                         |
| Night roll call                   | Owner, staff | Present, absent or on leave, per night                                             |
| Staff attendance                  | Owner, staff | Who came to work, per day; the owner also sees and downloads the month             |
| Dashboard: To Do & important info | Owner, staff | A link to the complaints not fixed yet; gone when there are none                   |
| Fees                              | Owner, staff | Payments to confirm, what is pending and paid, every invoice by floor and room     |
| Settings → Fees → Bill the month  | Owner        | Makes the month's rent invoices. Nothing makes them by itself                      |
| Reports → All hostels             | Owner        | Every hostel side by side, with a CSV                                              |
| Settings → Import                 | Owner        | Rooms and residents from CSV files                                                 |
| Resident's own page               | Resident     | The newest notice, the next meal, rent, complaints and messages to the office      |

## Staff

- The owner makes an **invitation link** and sends it. It works once, for 7
  days; only its hash is stored, and a new one for the same email replaces
  the old. Whoever holds it can join, so it must go only to that person.
  The account gets the email in the invitation, already confirmed.
- **Turning access off** takes effect on the next request: membership is the
  one gate to every table. Accounts are not deleted, because payments name
  who took the money. An account that is off does not count towards the plan.
- There is one staff role. Staff cannot change rates, void money, or see
  staff records, salaries or billing.
- **Staff records** are separate from sign-ins: a cook needs no account.

## Staff attendance

- Everyone in the staff records is on the sheet from the day they joined to
  the day they left. Each is present, half day, absent, on leave or week off,
  with an optional note.
- Staff can mark today and yesterday; the owner can correct any past day.
  Each mark names who made it. Someone marking their own attendance is
  visible, not prevented.
- The sheet never shows pay or phone numbers. The month is the owner's only.
- **It counts days and never changes pay.** The counts appear beside a salary
  under Expenses, for information.

## Expenses

- A mistake is voided with a reason, never edited or deleted.
- A salary names a staff record. Row-level security hides salaries from
  staff, so their totals and CSV leave them out.
- Payments to vendors are recorded on their complaints. Reports add them
  under their own heading, so do not enter them again.

## Enquiries

- Add anyone who asks about a bed, or press "Add to enquiries" beside a
  visitor who came for one. A number can be on the open list once.
- The list is in order of the day to call; a day that has come is in bold.
- "Register as resident" fills in the name, number and move-in day. Saving a
  resident with the same number closes the enquiry; if they register with
  another number, press "Moved in".
- Closed enquiries are deleted after 90 days, and open ones after 180 days
  with no change. Erasing a resident deletes theirs at once.

## Food

- A meal is served on the weekdays it has a menu for. Everyone with a bed is
  counted. Residents see the next meal and the next 7 days on their page, and
  can no longer skip one. Skips saved before 2 January 2027 still count, and show
  on the Food page, until their day has passed.
- Saving "who ate" marks the rest as missed, except those with a saved skip.

## Import

- CSV only, 500 rows and 1 MB at a time. The app checks every row and lists
  every mistake; the database then saves all of the file or none of it.
- Dates may be `15/08/2003` or `2003-08-15`. ID numbers are hashed in the app
  and never stored in full.
- Imported stays start on the joining date. They are not charged an
  admission fee or asked for a deposit, and no messages are sent. Set room
  rates from a date before the oldest month you want to bill.

## GST on resident invoices

Settings → Fees sets a rate and SAC for rent and each charge, once the hostel
has a GSTIN. Prices include GST, so a rate never changes what a resident
owes; the tax is shown on the invoice as CGST and SGST and in the GST summary
under Reports. Lines are stamped when the invoice is made, so old invoices
never change. **Ask a chartered accountant which rates apply**; the app has
no opinion and starts at none.

Tests: `tests/integration/staff-expenses.test.ts`,
`staff-attendance.test.ts`, `visitors-mess.test.ts`, `enquiries.test.ts`,
`import-consent-gst.test.ts`,
`tests/unit/import.test.ts`, `tests/e2e/operations.spec.ts` and
`tests/e2e/enquiries.spec.ts`.

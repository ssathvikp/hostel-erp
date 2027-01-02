# Data protection (E10-T10)

Hostel ERP stores personal data about residents (names, phone numbers,
addresses, dates of birth, guardians, and ID details saved before
January 2027, when the app stopped asking for them) on behalf of
hostel owners. Under India's **Digital Personal Data Protection Act 2023**
the hostel is the data fiduciary for its residents and Hostel ERP processes
the data for it. This page records what the product does and the retention
rules it follows.

> **Status: to be confirmed by a lawyer before the first paying hostel.**
> The retention periods below are proposals based on the usual Indian
> record-keeping rules. Nothing here is legal advice.

## What owners can do in the app

| Request                 | Where                                    | What happens                                                                                   |
| ----------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Export all hostel data  | Settings → Hostel → Your data            | One JSON file with every table for the hostel. Recorded in `data_requests`.                    |
| Erase a former resident | The resident's page, once they have left | Personal fields and the ID proof file are deleted for good; financial records stay. Recorded.  |
| Close the owner account | Settings → Hostel → Your data            | Scheduled 30 days ahead so a final export can be taken; can be cancelled until then. Recorded. |

Admins see every request at `/admin/requests`.

## What erasure removes and keeps

Removed: name (replaced by "Erased resident"), mobile and alternate
numbers, email, gender, date of birth, permanent address, guardian name and
number, notes, ID proof type, last 4 characters and keyed hash, the
ID proof file, the personal links, their notices of leaving, their messages to the office and the owner
with photos and PIN, what they sent about UPI payments with the screenshots, their place on message lists, the
SMS sent to them, and the emails to the owner that named them (bed given,
moved or left).
On complaints they reported themselves (room QR code or their own page),
their name is replaced by "Erased resident" wherever it was recorded (who
raised it, the history and their photos), and their written feedback on a
fix is deleted; the 1 to 5 rating stays.

Kept: the resident's record id, stays (dates, bed, rent), invoices with
their numbers and lines, payments and receipts, charges, deposits and
credit. These are financial records the hostel must keep (see below). They
show the resident as "Erased resident".

An erased resident cannot be edited or erased again (`resident_erased`).
Only a resident who has left can be erased: status vacated and no current
or future stay.

Other people's words can name a resident too, in a complaint or a comment on
it. Before erasing, the owner sees every complaint that uses the resident's
name or number and ticks those about this person; the words become
"[removed]". It is their choice because two residents can share a name.
Not covered: names inside photos, notices, and messages of other residents.

Deleting a staff or owner account that once changed an erased resident's
status works: the reference to the account is cleared, and nothing else on
the erased record can change.

Visitors, meal and roll-call records are kept while the hostel's account is
open and are part of the export. They show an erased resident as "Erased
resident". Visitors are themselves people whose data is held, so the lawyer
should also confirm how long to keep their names and numbers.

A confirmed UPI payment keeps its amount, date and reference, as part of the
money records. Screenshots can show a bank balance or another person's name,
so only the hostel's owner and staff can open them, through links that expire.
The export lists them but does not contain the pictures.

A resident can have a username and password. The password is stored only as a
slow hash, each sign-in lasts 30 days at most, and all of it is deleted when
the resident is erased ([resident-accounts.md](resident-accounts.md)).

Residents are not asked to agree to the privacy notice for now (see Consent
below). Agreements and withdrawals made earlier are kept with their dates in `resident_consents`, also after
erasure, as proof that consent was asked for; the record then names nobody. No
screen lets staff record consent for them (the function `record_consent` still
exists for imports and tests). The resident's record tells the office when
someone has withdrawn.

A backup made with `npm run backup` ([launch.md](launch.md)) still holds
anyone erased after it was made, so delete old ones.

A phone that turned on notifications is remembered by the address its browser
gave, until the link is replaced or erased, or the person signs out. Messages
pass through Google, Apple, Mozilla or Microsoft, encrypted, and hold no names
or amounts.

Staff attendance is personal data about employees. Only the owner sees the
month, and it is part of the export.

## Consent

**Nobody is asked for consent for now.** The owner had it taken off the
resident's page on 2 January 2027. Residents can read the notice
(`/legal/residents`) from Settings on their page. Staff have no screen to record
consent either.

Bring it back before charging hostels or opening to many of them: the DPDP Act
generally expects consent, and a lawyer should confirm what is needed. The old
code is listed in
[REMOVED_FEATURES_FOR_THE_FUTURE.md](../REMOVED_FEATURES_FOR_THE_FUTURE.md).

Consents given earlier are kept with the notice version, date, method and who
recorded them, and the date of any withdrawal. The notice tells residents to ask
the hostel office to withdraw; no screen records that yet. Changing the notice's
text means changing `RESIDENT_NOTICE_VERSION`. The text is a draft for the lawyer.

## Retention (proposed)

| Data                                       | Kept for                                                 | Basis to confirm                                |
| ------------------------------------------ | -------------------------------------------------------- | ----------------------------------------------- |
| Resident personal data                     | While they stay, then until erased or the account closes | DPDP Act 2023: no longer than the purpose needs |
| ID proof files                             | While they stay; erased with the resident                | DPDP Act 2023                                   |
| Invoices, payments and other money records | 8 years from the end of the financial year               | Income-tax and GST record-keeping rules         |
| SMS log                                    | 180 days, or until the resident is erased                | For checking what was sent                      |
| Email log                                  | 180 days, or until the resident it names is erased       | For checking what was sent                      |
| Payment screenshots                        | 90 days after the hostel's decision                      | For settling a dispute about a payment          |
| Messages to many residents                 | 90 days, or until the resident is erased                 | For checking what was sent                      |
| Enquiries about a bed                      | 90 days after closing, 180 days if nothing changes       | For calling people back                         |
| Staff attendance                           | While the hostel's account is open                       | Working out pay; labour record rules            |
| Admin audit log                            | 8 years                                                  | Accountability for access to customer data      |
| Closed accounts                            | Deleted 30 days after the request, except money records  | Notice period for a final export                |

## Closing an account (operator steps)

Closures are carried out by an operator, not automatically, until the
retention rules above are confirmed:

1. On or after the scheduled date (`/admin/requests` shows it as due),
   check that the owner has had the chance to export.
2. Erase every resident of the owner's hostels (each must have left; vacate
   them first if the hostel has closed).
3. Suspend the owner's hostels so nothing new can be recorded.
4. Keep the money records for the retention period, then delete the
   hostels and the owner's account.
5. Note the completion date against the request.

## Not in this task

- Automatic deletion jobs; they wait for the retention rules to be signed off.

# Residents' usernames and passwords

A resident can sign in at `/resident` with a username and a password they chose.
It opens the same page as their private link ([resident-home.md](resident-home.md)),
which keeps working beside it.

## For the hostel

On a resident's record, "Username and password" (owner and staff, for residents
with a bed):

- **Create username** makes one such as `arjun-nair-103-a`: first and last name,
  room, bed. A name in an Indian script is written in English letters, a long
  name is cut to the first name, and a taken username gets `-2`, `-3`. It is
  unique across all hostels, because the sign-in page does not ask which one.
- **The set-up link** is sent on WhatsApp or copied. The resident opens it and
  chooses a password. It works once, for 7 days, and is shown once; "New set-up
  link" replaces it.
- **Forgot the password**: send a new set-up link. The old password works until
  the new link is used, then every phone is signed out.
- **Turn off sign-in** (a lost phone) signs them out everywhere at once. The
  private link is separate: replace that too if it may be in wrong hands.
- **Update username** appears when the name, room or bed has changed. The
  username stays as it was until someone presses it. The password stays too.

There is no reset by email or SMS, because the app has no provider for either.
A resident who still has the private link can choose a new password there,
without the old one. Someone signed in with the password must type the present
one to change it.

## What the hostel can and cannot do

Nobody at the hostel sees or chooses a password. But whoever makes a set-up link
could open it themselves instead of sending it, just as staff can already open
the private link. The resident would notice: their password stops working, and
their page shows when it was last changed. Messages to only the owner still need
the PIN, which neither link gives.

## How signing in works

- The phone keeps a random secret in a cookie that scripts cannot read
  (`HttpOnly`, `SameSite=Lax`, `Secure` in production), for 30 days. The
  database keeps only its hash.
- The address becomes `/home/<page key>`, not the permanent link. The key is a
  one-way digest of the secret, and `private.resident_by_link` accepts it while
  the session lasts. So every `resident_home*` function works unchanged and
  checks it on every call.
- The key needs its own cookie, on pages and for everything sent from them.
  `requireOwnPhone` checks this before the database: an address copied to another
  phone, or a request written with it, leads to the sign-in page. **Call it in
  every new page or action that takes the resident's token**;
  `tests/unit/resident-own-phone.test.ts` fails if one does not.
- `/home/me` opens the page of whoever is signed in. Phone notifications use it,
  since the database cannot know the key.
- A session ends on sign out, a new password, the account being turned off, the
  private link being replaced, leaving the bed, erasure, or after 30 days.
- A password chosen from the private link is removed when that link is
  replaced: whoever had the link could have chosen it.

## Passwords and guessing

- bcrypt (pgcrypto, cost 10) over a SHA-256 of the password, as bcrypt reads only
  72 bytes. At least 8 characters; not only numbers, and not the username, name,
  phone number or a common word with numbers around it.
- An unknown username, a wrong password, an account that is off and a resident
  who has left get the same answer, after the same slow hash.
- In 15 minutes: 5 wrong tries for a username from one address, and 30 from one
  address for any. 20 for a username from everywhere pause it too, except at an
  address where that resident signed in during the last 30 days. So a stranger
  cannot keep them out of their usual place, and phones already signed in and the
  private link are never affected.
- Usernames typed and addresses are kept only as hashes, for a day (30 days
  for successful sign-ins).
- The address comes from `x-real-ip` on Vercel. Elsewhere it is the last one in
  `x-forwarded-for`, so the app must sit behind a proxy that adds it.

## Data

`private.resident_accounts`, `private.resident_account_sessions` and
`private.resident_sign_in_attempts`
(`20270102110000_resident_accounts.sql`) have row-level security, no policies and
no grants. Owners and staff go through `resident_account`,
`create_resident_account`, `resident_account_setup_link`,
`turn_resident_account` and `update_resident_username`, which refuse other
hostels. `resident_sign_in`, `resident_setup`, `resident_finish_setup`,
`resident_sign_out`, `resident_home_account` and `resident_home_password` run
only with the service role.

Erasing a resident deletes the account. The owner's data export
lists usernames with their dates, never a hash.

Tests: `tests/integration/resident-accounts.test.ts`,
`tests/integration/resident-own-phone.test.ts`,
`tests/e2e/resident-accounts.spec.ts`, `tests/unit/resident-username.test.ts`.

# Putting the site online

What to do, in order, to take Hostel ERP from this computer to real hostels.
[staging.md](staging.md) has the details of each service; this page is the
checklist. Prices and limits were checked on 2 January 2027: look again
before paying.

## Accounts only you can create

| Account         | Why                                | Cost                                                                                                                              |
| --------------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Supabase        | The database, sign-in and files    | Free to try (500 MB, 1 GB of files, **no backups**, pauses after a week unused). Pro: from $25 a month, daily backups, no pausing |
| Vercel          | Runs the website                   | Hobby is free but for non-commercial use only. Real hostels need Pro: see [pricing](https://vercel.com/pricing)                   |
| An email sender | Sign-up and password emails        | Most have a free amount. Needs a domain name you own                                                                              |
| A domain name   | The site's address, and the emails | Yearly                                                                                                                            |

Not needed to start: SMS, WhatsApp, Razorpay. Residents get messages on their
own page, and rent can be paid by UPI to the hostel's own ID.

**Use the free plans for a private test copy with made-up residents. Move to
paid plans before a real hostel puts residents' details in.**

## 1. Private test copy

Follow [staging.md](staging.md) from top to bottom. It ends with a test that
signs up an owner and takes a payment on the real internet.

## 2. Settings for the live site

Put the live values in `.env.production` on this computer. Git ignores that
file; never share or commit it. Then:

```bash
npm run check:launch -- .env.production
```

It lists what is missing or unsafe, without showing the values or sending
them anywhere. Fix every `FIX` line. A `LATER` line can wait. Then copy the
same values into Vercel.

Make the random keys on this computer:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
npx web-push generate-vapid-keys
```

Use a new random key for each of `ID_PROOF_HMAC_KEY`,
`PAYMENT_KEYS_ENCRYPTION_KEY` and `CRON_SECRET`. Keep them in a password
manager: changing the first two later breaks records already saved.

## 3. Before the first real resident

- [ ] The legal pages name a real business, address and grievance officer.
- [ ] A lawyer has read the pages under `/legal`. They are drafts.
- [ ] The Supabase project is on a plan with daily backups.
- [ ] One backup has been made with the command below, and kept off this computer too.
- [ ] An uptime monitor watches `/api/health`. It answers 200 when the site can reach its database service, and 503 when it cannot.
- [ ] You have signed up with a real email address, and the confirmation and password emails arrived.
- [ ] You have added one room, one resident and one payment, then opened the resident's page on a phone.
- [ ] The platform admin account has its second sign-in step switched on ([admin.md](admin.md)).

## 4. Start with one hostel

Use it beside their register for one month and compare the totals every week.
Add the next hostel only when they agree.

## Backups

Supabase's own backups do **not** include uploaded files such as payment
screenshots. This command saves everything to this computer:

```bash
npx supabase link --project-ref <ref>   # once
npm run backup
```

It makes a folder in `backups/` with the database, sign-ins and files. A
folder without a `COMPLETE` file did not finish: do not rely on it. The copy
holds residents' personal details, so keep it on an encrypted disk, and
delete old copies. When a resident's data is erased, delete backups made
before then once you no longer need them.

Weekly is the least; daily while hostels are entering payments.

### Restoring

Restore into a **new, empty** Supabase project, never over the live one. Use
the project's own migrations for the structure, and the backup for the data:
`schema.sql` alone lacks the rules on sign-ins and uploaded files, and is
kept only for reference. Check out the version of the code that was live
when the backup was made, then:

```bash
npx supabase link --project-ref <new ref>
npx supabase db push
psql "$NEW_DB_URL" -v ON_ERROR_STOP=1 -f scripts/restore-prepare.sql
psql "$NEW_DB_URL" --single-transaction -v ON_ERROR_STOP=1 -f backups/<folder>/data.sql
```

`NEW_DB_URL` is the new project's connection string (dashboard, Connect).
`restore-prepare.sql` empties the starting rows and refuses to run on a
project that already has accounts. A backup of the local stack also ends with
errors about `supabase_functions`, which exists only there.

Then upload each folder in `files/` to the storage bucket of the same name,
point the site's settings at the new project, and keep the same
`ID_PROOF_HMAC_KEY` and `PAYMENT_KEYS_ENCRYPTION_KEY`.

This was tried on 2 January 2027 with local data: every row came back. It has
not been tried on a hosted project yet.

Practise this once on the test copy before you need it.

## When something goes wrong

| What you see                   | Do this                                                                                 |
| ------------------------------ | --------------------------------------------------------------------------------------- |
| The site is down               | Open `/api/health`. `false` means Supabase: check its dashboard for a paused project    |
| A new version broke something  | Vercel, Deployments, the last good one, "Promote to Production" (or "Instant Rollback") |
| An error page with a reference | Search the Vercel logs for that reference                                               |
| A secret key was shared        | Make a new key in that service, change it in Vercel, deploy again                       |

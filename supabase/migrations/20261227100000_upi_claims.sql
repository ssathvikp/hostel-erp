-- UPI straight to the hostel's own account, with the resident's word for it.
--
-- The resident pays from any UPI app, then says so on their own page with the
-- 12-digit reference and, if they like, a screenshot. That is a claim: it
-- never counts as a payment until the owner or staff have looked at the bank
-- and confirmed it, which records the payment through record_payment().

-- ---------------------------------------------------------------------------
-- Files to delete from Storage
-- ---------------------------------------------------------------------------
-- Storage files can only be removed through its API, so the database queues
-- them here and the daily job (src/lib/outbox/files.ts) removes them. There
-- is no hostel_id: a row must outlive the hostel its file belonged to.
create table public.file_deletions (
  id uuid primary key default gen_random_uuid(),
  bucket text not null,
  path text not null,
  attempts integer not null default 0,
  created_at timestamptz not null default now()
);
alter table public.file_deletions enable row level security;
revoke all on public.file_deletions from anon, authenticated;

-- ---------------------------------------------------------------------------
-- The hostel's UPI ID
-- ---------------------------------------------------------------------------
create table public.upi_accounts (
  hostel_id uuid primary key references public.hostels (id) on delete cascade,
  vpa text not null,
  -- The name UPI apps show, so residents can check whom they pay.
  payee_name text not null,
  enabled boolean not null default true,
  updated_by_name text,
  updated_at timestamptz not null default now(),

  constraint upi_accounts_vpa_format
    check (vpa ~ '^[a-z0-9._-]{2,255}@[a-z][a-z0-9]{1,63}$'),
  constraint upi_accounts_payee_name_length check (char_length(btrim(payee_name)) between 1 and 60)
);

-- A changed UPI ID sends the rent elsewhere, so every change is kept.
create table public.upi_account_changes (
  id uuid primary key default gen_random_uuid(),
  hostel_id uuid not null references public.hostels (id) on delete cascade,
  action text not null,
  old_vpa text,
  new_vpa text not null,
  changed_by_name text,
  created_at timestamptz not null default now(),

  constraint upi_account_changes_action_valid
    check (action in ('added', 'changed', 'turned_on', 'turned_off'))
);
create index upi_account_changes_hostel_idx
  on public.upi_account_changes (hostel_id, created_at desc);

-- ---------------------------------------------------------------------------
-- "I have paid"
-- ---------------------------------------------------------------------------
-- A claim belongs to the resident, not to one invoice: people pay two months
-- in one transfer, which has one reference.
create table public.upi_claims (
  id uuid primary key default gen_random_uuid(),
  hostel_id uuid not null references public.hostels (id) on delete cascade,
  resident_id uuid not null,
  amount integer not null,
  paid_on date not null,
  reference text not null,
  -- The UPI ID the resident was shown.
  vpa text not null,
  proof_path text,
  proof_sha256 text,
  status text not null default 'waiting',
  decided_at timestamptz,
  decided_by uuid references public.profiles (id) on delete set null,
  decided_by_name text,
  reject_reason text,
  -- Empty when the whole amount became credit.
  payment_id uuid references public.payments (id) on delete set null,
  created_at timestamptz not null default now(),

  constraint upi_claims_resident_fkey foreign key (hostel_id, resident_id)
    references public.residents (hostel_id, id) on delete cascade,
  constraint upi_claims_amount_range check (amount between 1 and 100000000),
  constraint upi_claims_reference_format check (reference ~ '^[0-9]{12}$'),
  constraint upi_claims_sha_format check (proof_sha256 ~ '^[0-9a-f]{64}$'),
  constraint upi_claims_status_valid check (status in ('waiting', 'confirmed', 'rejected')),
  constraint upi_claims_decided check ((status = 'waiting') = (decided_at is null)),
  constraint upi_claims_reason check ((status = 'rejected') = (reject_reason is not null)),
  constraint upi_claims_reason_length check (char_length(btrim(reject_reason)) between 3 and 300)
);
create index upi_claims_waiting_idx on public.upi_claims (hostel_id, created_at)
  where status = 'waiting';
create index upi_claims_hostel_idx on public.upi_claims (hostel_id, status, decided_at desc);
create index upi_claims_resident_idx on public.upi_claims (resident_id, created_at desc);
create index upi_claims_payment_idx on public.upi_claims (payment_id) where payment_id is not null;
create index upi_claims_proof_idx on public.upi_claims (hostel_id, proof_sha256)
  where proof_sha256 is not null;
create unique index upi_claims_reference_waiting
  on public.upi_claims (hostel_id, reference) where status = 'waiting';

-- However a claim goes (erasure, a deleted hostel), its screenshot goes too.
create or replace function private.upi_claims_queue_file()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.file_deletions (bucket, path) values ('payment-proofs', old.proof_path);
  return null;
end;
$$;
create trigger upi_claims_queue_file after delete on public.upi_claims
  for each row when (old.proof_path is not null) execute function private.upi_claims_queue_file();

create trigger upi_accounts_require_account_can_write
  before insert or update on public.upi_accounts
  for each row execute function private.require_account_can_write();
create trigger upi_account_changes_require_account_can_write
  before insert or update on public.upi_account_changes
  for each row execute function private.require_account_can_write();
create trigger upi_claims_require_account_can_write
  before insert or update on public.upi_claims
  for each row execute function private.require_account_can_write();

alter table public.upi_accounts enable row level security;
alter table public.upi_account_changes enable row level security;
alter table public.upi_claims enable row level security;
revoke all on public.upi_accounts, public.upi_account_changes, public.upi_claims
  from anon, authenticated;
grant select on public.upi_accounts, public.upi_account_changes, public.upi_claims
  to authenticated;

create policy "upi accounts: members read" on public.upi_accounts
  for select to authenticated using (hostel_id in (select private.user_hostel_ids()));
create policy "upi account changes: owners read" on public.upi_account_changes
  for select to authenticated using (hostel_id in (select private.user_owned_hostel_ids()));
create policy "upi claims: members read" on public.upi_claims
  for select to authenticated using (hostel_id in (select private.user_hostel_ids()));

-- Screenshots live at <hostel_id>/<claim_id>/<file>, private. Only the server
-- writes them, so there is no upload or delete policy.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-proofs', 'payment-proofs', false, 5242880,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
create policy "payment-proofs: members read"
  on storage.objects for select to authenticated
  using (bucket_id = 'payment-proofs' and (storage.foldername(name))[1] in
         (select h::text from private.user_hostel_ids() as h));

-- ---------------------------------------------------------------------------
-- Setting the UPI ID: owners only
-- ---------------------------------------------------------------------------
alter table public.email_outbox drop constraint email_outbox_kind_valid;
alter table public.email_outbox add constraint email_outbox_kind_valid check (kind in (
  'hostel_suspended', 'hostel_restored', 'trial_reminder', 'trial_ended', 'payment_failed',
  'grace_ending', 'account_read_only', 'subscription_activated', 'subscription_cancelled',
  'billing_invoice', 'billing_credit_note', 'complaint_overdue', 'stay_notice', 'upi_changed'));

create or replace function private.set_upi_account(
  p_hostel_id uuid, p_vpa text, p_payee_name text, p_enabled boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  before public.upi_accounts;
  new_vpa text := lower(btrim(p_vpa));
  what text;
begin
  perform private.require_owned_hostel(p_hostel_id);
  perform pg_advisory_xact_lock(hashtextextended('upi_account:' || p_hostel_id::text, 0));
  select * into before from public.upi_accounts a where a.hostel_id = p_hostel_id;

  insert into public.upi_accounts (hostel_id, vpa, payee_name, enabled, updated_by_name)
  values (p_hostel_id, new_vpa, btrim(p_payee_name), p_enabled, private.actor_name())
  on conflict (hostel_id) do update
    set vpa = excluded.vpa, payee_name = excluded.payee_name, enabled = excluded.enabled,
        updated_by_name = excluded.updated_by_name, updated_at = now();

  what := case
    when before.hostel_id is null then 'added'
    when before.vpa <> new_vpa or before.payee_name <> btrim(p_payee_name) then 'changed'
    when not before.enabled and p_enabled then 'turned_on'
    when before.enabled and not p_enabled then 'turned_off'
  end;
  if what is null then
    return;
  end if;
  insert into public.upi_account_changes (hostel_id, action, old_vpa, new_vpa, changed_by_name)
  values (p_hostel_id, what, before.vpa, new_vpa, private.actor_name());

  if what = 'added' or before.vpa <> new_vpa then
    perform private.queue_owner_email(
      private.owner_of_hostel(p_hostel_id), 'upi_changed',
      'The UPI ID for your hostel was changed',
      'Residents of ' || (select h.name from public.hostels h where h.id = p_hostel_id)
      || ' are now asked to pay rent to ' || new_vpa
      || case when before.vpa is not null then ' instead of ' || before.vpa else '' end
      || '. Changed by ' || private.actor_name() || ' on '
      || to_char(now() at time zone 'Asia/Kolkata', 'DD Mon YYYY, HH24:MI')
      || '. If this was not you, turn UPI off under Settings, Online payments and change your '
      || 'password now.');
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- What a resident owes and has said they paid
-- ---------------------------------------------------------------------------
-- What no pending cheque already covers, over every open invoice.
create or replace function private.resident_owed(p_resident_id uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(greatest(b.balance - b.pending_cheques, 0)), 0)
    from public.invoice_balances b
   where b.resident_id = p_resident_id and b.status = 'issued';
$$;

create or replace function private.claims_waiting(
  p_resident_id uuid, p_within interval default null)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(c.amount), 0)
    from public.upi_claims c
   where c.resident_id = p_resident_id and c.status = 'waiting'
     and (p_within is null or c.created_at > now() - p_within);
$$;

-- Already waiting, or already recorded by hand ("UPI 1234 5678 9012").
create or replace function private.upi_reference_used(
  p_hostel_id uuid, p_reference text, p_except uuid default null)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.upi_claims c
     where c.hostel_id = p_hostel_id and c.reference = p_reference and c.status = 'waiting'
       and c.id is distinct from p_except
  ) or exists (
    select 1 from public.payments p
     where p.hostel_id = p_hostel_id and p.voided_at is null
       and regexp_replace(p.reference, '\D', '', 'g') = p_reference
  ) or exists (
    select 1 from public.resident_credit k
     where k.hostel_id = p_hostel_id and k.kind = 'received'
       and regexp_replace(k.reference, '\D', '', 'g') = p_reference
       -- Money beyond an invoice shares the reference of its payment: once
       -- that payment is voided, only credit taken by itself still counts.
       and not exists (
         select 1 from public.payments p
          where p.hostel_id = p_hostel_id and p.voided_at is not null
            and p.reference = k.reference)
  );
$$;

-- The Rent section of the resident's own page.
create or replace function private.resident_home_rent(p_hostel_id uuid, p_resident_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'upi', (
      select jsonb_build_object('vpa', a.vpa, 'payee_name', a.payee_name)
        from public.upi_accounts a
       where a.hostel_id = p_hostel_id and a.enabled
         and private.account_can_write(private.owner_of_hostel(p_hostel_id))
    ),
    'owed', private.resident_owed(p_resident_id),
    'waiting', private.claims_waiting(p_resident_id),
    'invoices', coalesce((
      select jsonb_agg(jsonb_build_object(
               'number', b.number, 'kind', b.kind, 'period_month', b.period_month,
               'due_date', b.due_date, 'open', b.balance - b.pending_cheques,
               'overdue', b.due_status = 'overdue')
             order by b.due_date, b.created_at)
        from public.invoice_balances b
       where b.resident_id = p_resident_id and b.status = 'issued'
         and b.balance - b.pending_cheques > 0
    ), '[]'::jsonb),
    'claims', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', c.id, 'amount', c.amount, 'paid_on', c.paid_on,
               'reference_end', right(c.reference, 4), 'status', c.status,
               'reject_reason', c.reject_reason, 'receipt_number', c.receipt,
               'created_at', c.created_at)
             order by c.created_at desc)
        from (select x.*, p.number as receipt
                from public.upi_claims x left join public.payments p on p.id = x.payment_id
               where x.resident_id = p_resident_id
               order by x.created_at desc limit 10) c
    ), '[]'::jsonb)
  );
$$;

-- ---------------------------------------------------------------------------
-- The resident's side: called by the server with the service role
-- ---------------------------------------------------------------------------
create or replace function private.resident_home_claim(
  p_token text, p_amount integer, p_paid_on date, p_reference text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me record;
  account public.upi_accounts;
  allowed bigint;
  claim uuid;
begin
  -- Paying works even while complaints are turned off.
  select * into me from private.require_resident_link(p_token, false);
  select * into account from public.upi_accounts a where a.hostel_id = me.hostel_id and a.enabled;
  if account.hostel_id is null
     or not private.account_can_write(private.owner_of_hostel(me.hostel_id)) then
    raise exception 'The hostel is not taking UPI here' using errcode = 'P0001', hint = 'upi_off';
  end if;
  if p_reference is null or p_reference !~ '^[0-9]{12}$' then
    raise exception 'A UPI reference is 12 digits' using errcode = 'P0001', hint = 'claim_reference';
  end if;
  if p_paid_on is null or p_paid_on > private.today_ist()
     or p_paid_on < private.today_ist() - 30 then
    raise exception 'Choose the day you paid' using errcode = 'P0001', hint = 'claim_date';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('upi_claims:' || me.resident_id::text, 0));
  perform pg_advisory_xact_lock(
    hashtextextended('upi_reference:' || me.hostel_id::text || p_reference, 0));

  if private.upi_reference_used(me.hostel_id, p_reference) then
    raise exception 'That payment is already recorded'
      using errcode = 'P0001', hint = 'claim_reference_used';
  end if;
  if (select count(*) from public.upi_claims c
       where c.resident_id = me.resident_id and c.created_at > now() - interval '1 day') >= 5 then
    raise exception 'Too many payments today' using errcode = 'P0001', hint = 'claim_limit';
  end if;
  allowed := private.resident_owed(me.resident_id) - private.claims_waiting(me.resident_id);
  if p_amount is null or p_amount < 100 or p_amount > allowed then
    raise exception 'The amount must be between 1 rupee and what is owed'
      using errcode = 'P0001', hint = 'claim_amount', detail = greatest(allowed, 0)::text;
  end if;

  insert into public.upi_claims (hostel_id, resident_id, amount, paid_on, reference, vpa)
  values (me.hostel_id, me.resident_id, p_amount, p_paid_on, p_reference, account.vpa)
  returning id into claim;
  return jsonb_build_object('id', claim, 'hostel_id', me.hostel_id);
end;
$$;

create or replace function private.resident_home_claim_proof(
  p_token text, p_claim_id uuid, p_path text, p_sha256 text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me record;
begin
  select * into me from private.require_resident_link(p_token, false);
  update public.upi_claims c
     set proof_path = p_path, proof_sha256 = p_sha256
   where c.id = p_claim_id and c.resident_id = me.resident_id
     and c.status = 'waiting' and c.proof_path is null
     and p_path like me.hostel_id::text || '/' || p_claim_id::text || '/%';
  if not found then
    raise exception 'Not found' using errcode = 'P0001', hint = 'resident_link';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- The hostel's side: after looking at the bank
-- ---------------------------------------------------------------------------
create or replace function private.confirm_upi_claim(
  p_claim_id uuid, p_amount integer, p_paid_on date, p_reference text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  claim public.upi_claims;
  target uuid;
  result jsonb;
begin
  select * into claim from public.upi_claims c where c.id = p_claim_id for update;
  -- The same answer for "not yours" and "not there".
  perform private.require_hostel_member(claim.hostel_id);
  if claim.status <> 'waiting' then
    raise exception 'Already decided' using errcode = 'P0001', hint = 'claim_decided';
  end if;
  -- A definer function passes the guards on payments made by signed-in
  -- users, so the date is checked here.
  if p_paid_on is null or p_paid_on > private.today_ist() then
    raise exception 'A payment date cannot be in the future'
      using errcode = 'P0001', hint = 'payment_future';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 100000000 then
    raise exception 'Enter an amount' using errcode = 'P0001', hint = 'payment_amount';
  end if;
  if p_reference is null or p_reference !~ '^[0-9]{12}$' then
    raise exception 'A UPI reference is 12 digits' using errcode = 'P0001', hint = 'claim_reference';
  end if;
  perform pg_advisory_xact_lock(
    hashtextextended('upi_reference:' || claim.hostel_id::text || p_reference, 0));
  if private.upi_reference_used(claim.hostel_id, p_reference, claim.id) then
    raise exception 'That reference is already recorded'
      using errcode = 'P0001', hint = 'claim_reference_used';
  end if;

  select b.id into target
    from public.invoice_balances b
   where b.hostel_id = claim.hostel_id and b.resident_id = claim.resident_id
     and b.status = 'issued' and b.balance - b.pending_cheques > 0
   order by b.due_date, b.created_at
   limit 1;
  if target is null then
    -- Paid some other way meanwhile. The money did arrive: keep it as credit.
    perform private.receive_credit(claim.resident_id, p_amount, p_paid_on, 'upi', p_reference,
                                   'Paid by UPI from the resident''s page');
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
end;
$$;

create or replace function private.reject_upi_claim(p_claim_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  claim public.upi_claims;
begin
  select * into claim from public.upi_claims c where c.id = p_claim_id for update;
  perform private.require_hostel_member(claim.hostel_id);
  if claim.status <> 'waiting' then
    raise exception 'Already decided' using errcode = 'P0001', hint = 'claim_decided';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) not between 3 and 300 then
    raise exception 'Say why' using errcode = 'P0001', hint = 'claim_reason';
  end if;
  update public.upi_claims
     set status = 'rejected', reject_reason = btrim(p_reason),
         decided_at = now(), decided_by = auth.uid(), decided_by_name = private.actor_name()
   where id = claim.id;
end;
$$;

-- Screenshots are kept for 90 days after the decision.
create or replace function private.purge_payment_proofs()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  purged integer;
begin
  with old as (
    select c.id, c.proof_path from public.upi_claims c
     where c.proof_path is not null and c.decided_at < now() - interval '90 days'
       for update
  ), queued as (
    insert into public.file_deletions (bucket, path)
    select 'payment-proofs', old.proof_path from old
  )
  update public.upi_claims c set proof_path = null from old where c.id = old.id;
  get diagnostics purged = row_count;
  return purged;
end;
$$;
select cron.schedule('purge-payment-proofs', '55 3 * * *',
                     $$select private.purge_payment_proofs()$$);

-- ---------------------------------------------------------------------------
-- What the claims change elsewhere
-- ---------------------------------------------------------------------------
-- A slow office should not cost the resident a late fee: a claim made in the
-- last 3 days holds it back. The fee is worked out from the due date, so a
-- rejected claim loses the hostel nothing.
create or replace function private.apply_late_fees(p_hostel_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  rule public.late_fee_rules%rowtype;
  today date := private.today_ist();
  inv record;
  fee integer;
  changed integer := 0;
  touched integer;
begin
  select * into rule from public.late_fee_rules r where r.hostel_id = p_hostel_id and r.active;
  if not found then
    return 0;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('late_fees:' || p_hostel_id::text, 0));

  for inv in
    select b.id, b.resident_id, b.due_date, b.period_month, b.number
      from public.invoice_balances b
     where b.hostel_id = p_hostel_id
       and b.status = 'issued'
       and b.balance - b.pending_cheques > 0
       and b.due_date + rule.grace_days < today
       and private.claims_waiting(b.resident_id, interval '3 days') = 0
  loop
    fee := private.late_fee_amount(rule, inv.due_date, today);
    if fee <= 0 then
      continue;
    end if;

    -- Grow a pending fee; billed and waived fees never change.
    update public.resident_charges c
       set amount = fee
     where c.for_invoice_id = inv.id
       and c.kind = 'late_fee'
       and c.status = 'pending'
       and c.amount < fee;
    get diagnostics touched = row_count;
    changed := changed + touched;

    if not exists (select 1 from public.resident_charges c where c.for_invoice_id = inv.id) then
      insert into public.resident_charges
        (hostel_id, resident_id, kind, description, amount, charge_date, for_invoice_id)
      values
        (p_hostel_id, inv.resident_id, 'late_fee', 'Late fee on ' || inv.number, fee, today, inv.id);
      changed := changed + 1;
    end if;
  end loop;
  return changed;
end;
$$;


-- Nobody is reminded of money they have said they paid this week.
create or replace function private.queue_fee_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := private.today_ist();
  item record;
  total integer := 0;
begin
  for item in
    select b.id as invoice_id, b.hostel_id, b.resident_id, b.due_date, r.phone,
           left(h.name, 30) as hostel_name,
           b.balance - b.pending_cheques as owed
      from public.message_settings s
      join public.hostels h on h.id = s.hostel_id and h.status = 'active'
      join public.invoice_balances b on b.hostel_id = h.id
      join public.residents r on r.id = b.resident_id
     where s.fee_reminders
       and private.account_can_write(h.owner_id)
       and b.status = 'issued'
       and b.due_date between today and today + s.remind_days_before
       and b.balance - b.pending_cheques > 0
       and private.claims_waiting(b.resident_id, interval '7 days') < private.resident_owed(b.resident_id)
       and r.phone is not null and r.status <> 'blocked'
  loop
    if private.queue_sms(
      item.hostel_id, 'fee_due', item.phone,
      array[private.sms_rupees(item.owed), item.hostel_name, to_char(item.due_date, 'DD Mon YYYY')],
      private.sms_rupees(item.owed) || ' due on ' || to_char(item.due_date, 'DD Mon YYYY'),
      'fee_due:' || item.invoice_id, item.resident_id, item.invoice_id, interval '2 days'
    ) then
      total := total + 1;
    end if;
  end loop;

  for item in
    select b.hostel_id, b.resident_id, r.phone, left(h.name, 30) as hostel_name,
           sum(b.balance - b.pending_cheques) as owed, min(b.due_date) as since,
           s.overdue_every_days, s.overdue_max
      from public.message_settings s
      join public.hostels h on h.id = s.hostel_id and h.status = 'active'
      join public.invoice_balances b on b.hostel_id = h.id
      join public.residents r on r.id = b.resident_id
     where s.fee_reminders
       and private.account_can_write(h.owner_id)
       and b.status = 'issued'
       and b.due_date < today
       and b.balance - b.pending_cheques > 0
       and private.claims_waiting(b.resident_id, interval '7 days') < private.resident_owed(b.resident_id)
       and r.phone is not null and r.status <> 'blocked'
     group by b.hostel_id, b.resident_id, r.phone, h.name, s.overdue_every_days, s.overdue_max
  loop
    if (select count(*) >= item.overdue_max
               or max((o.created_at at time zone 'Asia/Kolkata')::date) > today - item.overdue_every_days
          from public.sms_outbox o
         where o.resident_id = item.resident_id and o.kind = 'fee_overdue'
           and o.cancelled_at is null
           and (o.created_at at time zone 'Asia/Kolkata')::date > item.since) then
      continue;
    end if;
    if private.queue_sms(
      item.hostel_id, 'fee_overdue', item.phone,
      array[private.sms_rupees(item.owed), item.hostel_name, to_char(item.since, 'DD Mon YYYY')],
      private.sms_rupees(item.owed) || ' overdue since ' || to_char(item.since, 'DD Mon YYYY'),
      'fee_overdue:' || item.resident_id || ':' || today, item.resident_id, null, interval '2 days'
    ) then
      total := total + 1;
    end if;
  end loop;
  return total;
end;
$$;


create or replace function private.resident_home(p_token text)
returns jsonb
language plpgsql
stable security definer
set search_path = ''
as $$
declare
  me record;
begin
  select * into me from private.resident_by_link(p_token);
  if me.resident_id is null then
    return null;
  end if;
  return jsonb_build_object(
    'resident_name', split_part(me.full_name, ' ', 1),
    'hostel_name', me.hostel_name,
    'room_number', me.room_number,
    'bed_label', me.bed_label,
    'since', me.since,
    'reporting', me.reporting,
    'rent', private.resident_home_rent(me.hostel_id, me.resident_id),
    'notices', coalesce((
      select jsonb_agg(to_jsonb(n) order by n.pinned desc, n.created_at desc)
        from (select hn.id, hn.kind, hn.title, hn.body, hn.file_path, hn.pinned, hn.created_at
                from public.hostel_notices hn
               where hn.hostel_id = me.hostel_id and hn.removed_at is null
                 and (hn.show_until is null or hn.show_until >= private.today_ist())
               order by hn.pinned desc, hn.created_at desc
               limit 50) n
    ), '[]'::jsonb),
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.name)
        from public.complaint_categories c where c.hostel_id = me.hostel_id and c.active
    ), '[]'::jsonb),
    'complaints', private.resident_complaints(me.hostel_id, me.resident_id),
    -- The privacy notice this resident agreed to last, if any.
    'consent_version', (
      select c.notice_version from public.resident_consents c
       where c.resident_id = me.resident_id and c.withdrawn_at is null
       order by c.given_at desc limit 1
    ),
    'meals', coalesce((
      select jsonb_agg(jsonb_build_object('weekday', m.weekday, 'meal', m.meal, 'items', m.items)
                       order by m.weekday,
                         array_position(array['breakfast', 'lunch', 'snacks', 'dinner'], m.meal))
        from public.meal_menus m where m.hostel_id = me.hostel_id
    ), '[]'::jsonb),
    'skipping', coalesce((
      select jsonb_agg(jsonb_build_object('day', a.meal_date, 'meal', a.meal))
        from public.meal_attendance a
       where a.resident_id = me.resident_id and a.status = 'skipping'
         and a.meal_date > private.today_ist()
    ), '[]'::jsonb),
    'queries', coalesce((
      select jsonb_agg(jsonb_build_object('id', q.id, 'question', q.question, 'answer', q.answer,
                                          'created_at', q.created_at, 'answered_at', q.answered_at)
                       order by q.created_at desc)
        from public.resident_queries q
       where q.resident_id = me.resident_id and q.created_at > now() - interval '90 days'
    ), '[]'::jsonb)
  );
end;
$$;


create or replace function private.residents_erase_home()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.resident_links where resident_id = new.id;
  delete from public.resident_queries where resident_id = new.id;
  -- The payment itself stays, as accounts need; its screenshot does not.
  delete from public.upi_claims where resident_id = new.id;
  return null;
end;
$$;


create or replace function public.export_hostel_data(p_hostel_id uuid)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  result jsonb;
begin
  if p_hostel_id is null or p_hostel_id not in (select private.user_owned_hostel_ids()) then
    raise exception 'You do not have permission to do that' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'exported_at', now(),
    'format', 'Hostel ERP export, version 1',
    'hostel', (select to_jsonb(h) from public.hostels h where h.id = p_hostel_id),
    'rooms', coalesce((select jsonb_agg(to_jsonb(t) order by t.room_number) from public.rooms t where t.hostel_id = p_hostel_id), '[]'),
    'beds', coalesce((select jsonb_agg(to_jsonb(t) order by t.bed_label) from public.beds t where t.hostel_id = p_hostel_id), '[]'),
    'residents', coalesce((select jsonb_agg(to_jsonb(t) - 'id_proof_hash' order by t.created_at) from public.residents t where t.hostel_id = p_hostel_id), '[]'),
    'allocations', coalesce((select jsonb_agg(to_jsonb(t) order by t.start_date) from public.allocations t where t.hostel_id = p_hostel_id), '[]'),
    'allocation_events', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.allocation_events t where t.hostel_id = p_hostel_id), '[]'),
    'fee_structures', coalesce((select jsonb_agg(to_jsonb(t)) from public.fee_structures t where t.hostel_id = p_hostel_id), '[]'),
    'fee_heads', coalesce((select jsonb_agg(to_jsonb(t)) from public.fee_heads t where t.hostel_id = p_hostel_id), '[]'),
    'fee_head_rates', coalesce((select jsonb_agg(to_jsonb(t)) from public.fee_head_rates t where t.hostel_id = p_hostel_id), '[]'),
    'invoices', coalesce((select jsonb_agg(to_jsonb(t) order by t.period_month) from public.invoices t where t.hostel_id = p_hostel_id), '[]'),
    'invoice_lines', coalesce((select jsonb_agg(to_jsonb(t)) from public.invoice_lines t where t.hostel_id = p_hostel_id), '[]'),
    'payments', coalesce((select jsonb_agg(to_jsonb(t) order by t.paid_at) from public.payments t where t.hostel_id = p_hostel_id), '[]'),
    'resident_charges', coalesce((select jsonb_agg(to_jsonb(t)) from public.resident_charges t where t.hostel_id = p_hostel_id), '[]'),
    'discounts', coalesce((select jsonb_agg(to_jsonb(t)) from public.discounts t where t.hostel_id = p_hostel_id), '[]'),
    'resident_credit', coalesce((select jsonb_agg(to_jsonb(t)) from public.resident_credit t where t.hostel_id = p_hostel_id), '[]'),
    'deposit_ledger', coalesce((select jsonb_agg(to_jsonb(t)) from public.deposit_ledger t where t.hostel_id = p_hostel_id), '[]'),
    'meter_readings', coalesce((select jsonb_agg(to_jsonb(t)) from public.meter_readings t where t.hostel_id = p_hostel_id), '[]'),
    'complaints', coalesce((select jsonb_agg(to_jsonb(t) order by t.number) from public.complaints t where t.hostel_id = p_hostel_id), '[]'),
    'complaint_events', coalesce((select jsonb_agg(to_jsonb(t) order by t.id) from public.complaint_events t where t.hostel_id = p_hostel_id), '[]'),
    'resident_fee_exemptions', coalesce((select jsonb_agg(to_jsonb(t)) from public.resident_fee_exemptions t where t.hostel_id = p_hostel_id), '[]'),
    'late_fee_rules', coalesce((select jsonb_agg(to_jsonb(t)) from public.late_fee_rules t where t.hostel_id = p_hostel_id), '[]'),
    'deposit_amounts', coalesce((select jsonb_agg(to_jsonb(t)) from public.deposit_amounts t where t.hostel_id = p_hostel_id), '[]'),
    'electricity_rates', coalesce((select jsonb_agg(to_jsonb(t)) from public.electricity_rates t where t.hostel_id = p_hostel_id), '[]'),
    'payment_links', coalesce((select jsonb_agg(to_jsonb(t)) from public.payment_links t where t.hostel_id = p_hostel_id), '[]'),
    'gateway_payments', coalesce((select jsonb_agg(to_jsonb(t)) from public.gateway_payments t where t.hostel_id = p_hostel_id), '[]'),
    'gateway_refunds', coalesce((select jsonb_agg(to_jsonb(t)) from public.gateway_refunds t where t.hostel_id = p_hostel_id), '[]'),
    'gateway_settlements', coalesce((select jsonb_agg(to_jsonb(t)) from public.gateway_settlements t where t.hostel_id = p_hostel_id), '[]'),
    'upi_account', (select to_jsonb(t) from public.upi_accounts t where t.hostel_id = p_hostel_id),
    'upi_account_changes', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.upi_account_changes t where t.hostel_id = p_hostel_id), '[]'),
    'upi_claims', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.upi_claims t where t.hostel_id = p_hostel_id), '[]'),
    'complaint_categories', coalesce((select jsonb_agg(to_jsonb(t)) from public.complaint_categories t where t.hostel_id = p_hostel_id), '[]'),
    'complaint_targets', coalesce((select jsonb_agg(to_jsonb(t)) from public.complaint_targets t where t.hostel_id = p_hostel_id), '[]'),
    'complaint_attachments', coalesce((select jsonb_agg(to_jsonb(t)) from public.complaint_attachments t where t.hostel_id = p_hostel_id), '[]'),
    'maintenance_schedules', coalesce((select jsonb_agg(to_jsonb(t)) from public.maintenance_schedules t where t.hostel_id = p_hostel_id), '[]'),
    'hostel_notices', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.hostel_notices t where t.hostel_id = p_hostel_id), '[]'),
    'resident_queries', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.resident_queries t where t.hostel_id = p_hostel_id), '[]'),
    'message_settings', coalesce((select jsonb_agg(to_jsonb(t) order by t.hostel_id) from public.message_settings t where t.hostel_id = p_hostel_id), '[]'),
    'staff_records', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.staff_records t where t.hostel_id = p_hostel_id), '[]'),
    'expenses', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.expenses t where t.hostel_id = p_hostel_id), '[]'),
    'visitors', coalesce((select jsonb_agg(to_jsonb(t) order by t.came_at) from public.visitors t where t.hostel_id = p_hostel_id), '[]'),
    'meal_menus', coalesce((select jsonb_agg(to_jsonb(t) order by t.weekday) from public.meal_menus t where t.hostel_id = p_hostel_id), '[]'),
    'meal_attendance', coalesce((select jsonb_agg(to_jsonb(t) order by t.meal_date) from public.meal_attendance t where t.hostel_id = p_hostel_id), '[]'),
    'night_attendance', coalesce((select jsonb_agg(to_jsonb(t) order by t.night) from public.night_attendance t where t.hostel_id = p_hostel_id), '[]'),
    'resident_consents', coalesce((select jsonb_agg(to_jsonb(t) order by t.given_at) from public.resident_consents t where t.hostel_id = p_hostel_id), '[]'),
    'workers', coalesce((select jsonb_agg(to_jsonb(w)) from public.workers w
                          join public.worker_hostels wh on wh.worker_id = w.id and wh.hostel_id = p_hostel_id), '[]'),
    'vendor_payouts', coalesce((select jsonb_agg(to_jsonb(t)) from public.vendor_payouts t where t.hostel_id = p_hostel_id), '[]')
  ) into result;

  perform private.record_data_request('export', p_hostel_id, null, null);
  return result;
end;
$$;


-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------
create or replace function public.set_upi_account(
  p_hostel_id uuid, p_vpa text, p_payee_name text, p_enabled boolean)
returns void language sql security invoker set search_path = ''
as $$ select private.set_upi_account(p_hostel_id, p_vpa, p_payee_name, p_enabled); $$;
create or replace function public.confirm_upi_claim(
  p_claim_id uuid, p_amount integer, p_paid_on date, p_reference text)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.confirm_upi_claim(p_claim_id, p_amount, p_paid_on, p_reference); $$;
create or replace function public.reject_upi_claim(p_claim_id uuid, p_reason text)
returns void language sql security invoker set search_path = ''
as $$ select private.reject_upi_claim(p_claim_id, p_reason); $$;
create or replace function public.resident_home_claim(
  p_token text, p_amount integer, p_paid_on date, p_reference text)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.resident_home_claim(p_token, p_amount, p_paid_on, p_reference); $$;
create or replace function public.resident_home_claim_proof(
  p_token text, p_claim_id uuid, p_path text, p_sha256 text)
returns void language sql security invoker set search_path = ''
as $$ select private.resident_home_claim_proof(p_token, p_claim_id, p_path, p_sha256); $$;

revoke execute on function
  private.upi_claims_queue_file(), private.resident_owed(uuid),
  private.claims_waiting(uuid, interval), private.upi_reference_used(uuid, text, uuid),
  private.resident_home_rent(uuid, uuid), private.purge_payment_proofs(),
  private.set_upi_account(uuid, text, text, boolean),
  private.confirm_upi_claim(uuid, integer, date, text), private.reject_upi_claim(uuid, text),
  private.resident_home_claim(text, integer, date, text),
  private.resident_home_claim_proof(text, uuid, text, text),
  public.set_upi_account(uuid, text, text, boolean),
  public.confirm_upi_claim(uuid, integer, date, text), public.reject_upi_claim(uuid, text),
  public.resident_home_claim(text, integer, date, text),
  public.resident_home_claim_proof(text, uuid, text, text)
  from public, anon, authenticated;
grant execute on function
  private.set_upi_account(uuid, text, text, boolean),
  private.confirm_upi_claim(uuid, integer, date, text), private.reject_upi_claim(uuid, text),
  public.set_upi_account(uuid, text, text, boolean),
  public.confirm_upi_claim(uuid, integer, date, text), public.reject_upi_claim(uuid, text)
  to authenticated;
grant execute on function
  private.resident_home_claim(text, integer, date, text),
  private.resident_home_claim_proof(text, uuid, text, text),
  public.resident_home_claim(text, integer, date, text),
  public.resident_home_claim_proof(text, uuid, text, text)
  to service_role;

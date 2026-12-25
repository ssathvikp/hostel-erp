-- EP-12: staff sign-ins the owner manages, records of everyone on the
-- payroll, and what the hostel spends.

set check_function_bodies = off;

-- ---------------------------------------------------------------------------
-- Turning a staff sign-in off
-- ---------------------------------------------------------------------------
-- An account that recorded payments cannot be deleted without losing who
-- took the money, so access is switched off instead. Membership is the one
-- gate to every tenant table, so a switched-off account sees nothing.
alter table public.profiles add column disabled_at timestamptz;

create or replace function private.user_hostel_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select h.id from public.hostels h where h.owner_id = (select auth.uid())
  union
  select p.hostel_id from public.profiles p
   where p.id = (select auth.uid()) and p.hostel_id is not null and p.disabled_at is null;
$$;

create or replace function private.current_staff_hostel_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.hostel_id from public.profiles p
   where p.id = (select auth.uid()) and p.disabled_at is null;
$$;

-- A switched-off sign-in does not count towards the plan.
create or replace function private.account_usage(p_owner_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'beds', (select count(*) from public.beds b
              join public.hostels h on h.id = b.hostel_id
             where h.owner_id = p_owner_id and b.archived_at is null),
    'hostels', (select count(*) from public.hostels h where h.owner_id = p_owner_id),
    'staff', (select count(*) from public.profiles p
               join public.hostels h on h.id = p.hostel_id
              where h.owner_id = p_owner_id and p.role = 'staff' and p.disabled_at is null)
  );
$$;

create or replace function private.profiles_check_staff_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role = 'staff' and new.hostel_id is not null and new.disabled_at is null
     and (tg_op = 'INSERT' or old.role is distinct from 'staff'
          or old.hostel_id is distinct from new.hostel_id
          or old.disabled_at is not null) then
    perform private.check_plan_limit(private.owner_of_hostel(new.hostel_id), 'staff');
  end if;
  return null;
end;
$$;

drop trigger profiles_check_staff_limit on public.profiles;
create trigger profiles_check_staff_limit
  after insert or update of role, hostel_id, disabled_at on public.profiles
  for each row execute function private.profiles_check_staff_limit();

create or replace function private.require_owned_hostel(p_hostel_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_hostel_id is null or p_hostel_id not in (select private.user_owned_hostel_ids()) then
    raise exception 'You do not have permission to do that' using errcode = '42501';
  end if;
end;
$$;

-- Switches a staff sign-in off or on again, or moves it to another of the
-- owner's hostels.
create or replace function private.set_staff_access(p_profile_id uuid, p_active boolean, p_hostel_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_hostel uuid;
begin
  select p.hostel_id into current_hostel from public.profiles p
   where p.id = p_profile_id and p.role = 'staff' for update;
  perform private.require_owned_hostel(current_hostel);
  if p_hostel_id is not null then
    perform private.require_owned_hostel(p_hostel_id);
  end if;
  update public.profiles
     set disabled_at = case when p_active then null else coalesce(disabled_at, now()) end,
         hostel_id = coalesce(p_hostel_id, hostel_id)
   where id = p_profile_id;
end;
$$;

create or replace function public.set_staff_access(
  p_profile_id uuid, p_active boolean, p_hostel_id uuid default null
)
returns void
language sql
set search_path = ''
as $$ select private.set_staff_access(p_profile_id, p_active, p_hostel_id); $$;

-- ---------------------------------------------------------------------------
-- Invitations
-- ---------------------------------------------------------------------------
-- The owner shares the link; whoever opens it sets a password and becomes
-- staff of that one hostel. Only a hash of the link is kept.
create table public.staff_invitations (
  id uuid primary key default gen_random_uuid(),
  hostel_id uuid not null references public.hostels (id) on delete cascade,
  email text not null,
  full_name text not null,
  phone text,
  token_hash text not null unique,
  invited_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  accepted_by uuid references public.profiles (id) on delete set null,
  revoked_at timestamptz,

  constraint staff_invitations_email_format check (email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  constraint staff_invitations_email_lower check (email = lower(email)),
  constraint staff_invitations_name_length check (char_length(btrim(full_name)) between 1 and 120),
  constraint staff_invitations_phone_format check (phone ~ '^[6-9][0-9]{9}$')
);

create unique index staff_invitations_one_open
  on public.staff_invitations (hostel_id, email)
  where accepted_at is null and revoked_at is null;

create trigger staff_invitations_require_account_can_write
  before insert or update or delete on public.staff_invitations
  for each row execute function private.require_account_can_write();

alter table public.staff_invitations enable row level security;
revoke all on public.staff_invitations from anon, authenticated;
grant select (id, hostel_id, email, full_name, phone, created_at, expires_at, accepted_at, revoked_at)
  on public.staff_invitations to authenticated;
create policy "staff invitations: owners read"
  on public.staff_invitations for select to authenticated
  using (hostel_id in (select private.user_owned_hostel_ids()));

create or replace function private.invite_staff(
  p_hostel_id uuid, p_email text, p_full_name text, p_phone text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner uuid := auth.uid();
  plan public.plans;
  token text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  perform private.require_owned_hostel(p_hostel_id);
  if (select h.status from public.hostels h where h.id = p_hostel_id) <> 'active' then
    raise exception 'This hostel is not active' using errcode = 'P0001', hint = 'hostel_suspended';
  end if;
  -- Say so now rather than when the invited person has typed everything in.
  plan := private.account_plan(owner);
  if plan.max_staff is not null
     and (private.account_usage(owner) ->> 'staff')::integer >= plan.max_staff then
    raise exception 'Your % plan allows up to % staff accounts', plan.name, plan.max_staff
      using errcode = 'P0001', hint = 'plan_limit_staff';
  end if;
  -- A new invitation replaces the last one, so only one link ever works.
  update public.staff_invitations set revoked_at = now()
   where hostel_id = p_hostel_id and email = lower(btrim(p_email))
     and accepted_at is null and revoked_at is null;
  insert into public.staff_invitations (hostel_id, email, full_name, phone, token_hash)
  values (p_hostel_id, lower(btrim(p_email)), btrim(p_full_name), p_phone, private.hash_token(token));
  return token;
end;
$$;

create or replace function public.invite_staff(
  p_hostel_id uuid, p_email text, p_full_name text, p_phone text default null
)
returns text
language sql
set search_path = ''
as $$ select private.invite_staff(p_hostel_id, p_email, p_full_name, p_phone); $$;

create or replace function private.revoke_staff_invitation(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.staff_invitations set revoked_at = now()
   where id = p_id and accepted_at is null and revoked_at is null
     and hostel_id in (select private.user_owned_hostel_ids());
  if not found then
    raise exception 'Invitation not found' using errcode = 'P0001', hint = 'invitation_not_found';
  end if;
end;
$$;

create or replace function public.revoke_staff_invitation(p_id uuid)
returns void
language sql
set search_path = ''
as $$ select private.revoke_staff_invitation(p_id); $$;

-- For the invitation page. Service role only: the visitor has no account.
create or replace function private.staff_invitation(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('hostel_name', h.name, 'email', i.email, 'full_name', i.full_name)
    from public.staff_invitations i
    join public.hostels h on h.id = i.hostel_id and h.status = 'active'
   where i.token_hash = private.hash_token(p_token)
     and i.accepted_at is null and i.revoked_at is null and i.expires_at > now();
$$;

create or replace function public.staff_invitation(p_token text)
returns jsonb
language sql
stable
set search_path = ''
as $$ select private.staff_invitation(p_token); $$;

-- Turns the account just made for the invitation into staff of its hostel.
create or replace function private.accept_staff_invitation(p_token text, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  invite public.staff_invitations;
begin
  select * into invite from public.staff_invitations i
   where i.token_hash = private.hash_token(p_token)
     and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()
   for update;
  if invite.id is null then
    raise exception 'This invitation no longer works' using errcode = 'P0001', hint = 'invitation_not_found';
  end if;
  if not exists (select 1 from auth.users u where u.id = p_user_id and lower(u.email) = invite.email)
     or exists (select 1 from public.hostels h where h.owner_id = p_user_id) then
    raise exception 'This account cannot take the invitation' using errcode = 'P0001', hint = 'invitation_account';
  end if;
  update public.profiles
     set role = 'staff', hostel_id = invite.hostel_id, full_name = invite.full_name, phone = invite.phone
   where id = p_user_id and role = 'owner';
  if not found then
    raise exception 'This account cannot take the invitation' using errcode = 'P0001', hint = 'invitation_account';
  end if;
  update public.staff_invitations set accepted_at = now(), accepted_by = p_user_id where id = invite.id;
end;
$$;

create or replace function public.accept_staff_invitation(p_token text, p_user_id uuid)
returns void
language sql
set search_path = ''
as $$ select private.accept_staff_invitation(p_token, p_user_id); $$;

-- ---------------------------------------------------------------------------
-- Staff records
-- ---------------------------------------------------------------------------
-- Everyone who works at the hostel, whether or not they sign in. Pay is
-- private, so only the owner can read these.
create table public.staff_records (
  id uuid primary key default gen_random_uuid(),
  hostel_id uuid not null references public.hostels (id) on delete cascade,
  full_name text not null,
  phone text,
  job text not null,
  monthly_salary integer,
  joined_on date not null default private.today_ist(),
  left_on date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint staff_records_hostel_id_id_key unique (hostel_id, id),
  constraint staff_records_name_length check (char_length(btrim(full_name)) between 1 and 120),
  constraint staff_records_phone_format check (phone ~ '^[6-9][0-9]{9}$'),
  constraint staff_records_job_valid check (job in (
    'manager', 'warden', 'cook', 'cleaner', 'security', 'maintenance', 'accountant', 'other')),
  constraint staff_records_salary_range check (monthly_salary between 1 and 100000000),
  constraint staff_records_dates_ordered check (left_on >= joined_on),
  constraint staff_records_notes_length check (char_length(btrim(notes)) between 1 and 500)
);

create index staff_records_hostel_idx on public.staff_records (hostel_id, full_name);
create trigger staff_records_set_updated_at
  before update on public.staff_records
  for each row execute function private.set_updated_at();
create trigger staff_records_require_account_can_write
  before insert or update or delete on public.staff_records
  for each row execute function private.require_account_can_write();

alter table public.staff_records enable row level security;
revoke all on public.staff_records from anon, authenticated;
grant select on public.staff_records to authenticated;
grant insert (hostel_id, full_name, phone, job, monthly_salary, joined_on, left_on, notes)
  on public.staff_records to authenticated;
grant update (full_name, phone, job, monthly_salary, joined_on, left_on, notes)
  on public.staff_records to authenticated;
create policy "staff records: owners only"
  on public.staff_records for all to authenticated
  using (hostel_id in (select private.user_owned_hostel_ids()))
  with check (hostel_id in (select private.user_owned_hostel_ids()));

-- ---------------------------------------------------------------------------
-- Expenses
-- ---------------------------------------------------------------------------
-- Money out. A mistake is voided with a reason, never edited or deleted, as
-- with payments. Staff record day-to-day spending; salaries are the owner's.
create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  hostel_id uuid not null references public.hostels (id) on delete cascade,
  category text not null,
  amount integer not null,
  spent_on date not null,
  paid_to text,
  mode text not null,
  reference text,
  note text,
  staff_record_id uuid,
  recorded_by uuid default auth.uid() references public.profiles (id) on delete set null,
  recorded_by_name text,
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  void_reason text,

  constraint expenses_staff_record_fkey foreign key (hostel_id, staff_record_id)
    references public.staff_records (hostel_id, id),
  constraint expenses_category_valid check (category in (
    'rent', 'salary', 'groceries', 'electricity', 'water', 'gas', 'internet', 'repairs',
    'cleaning', 'supplies', 'taxes', 'other')),
  constraint expenses_salary_names_staff check ((category = 'salary') = (staff_record_id is not null)),
  constraint expenses_amount_range check (amount between 1 and 1000000000),
  constraint expenses_mode_valid check (mode in ('cash', 'upi', 'bank_transfer', 'card', 'cheque')),
  constraint expenses_paid_to_length check (char_length(btrim(paid_to)) between 1 and 120),
  constraint expenses_reference_length check (char_length(btrim(reference)) between 1 and 100),
  constraint expenses_note_length check (char_length(btrim(note)) between 1 and 500),
  constraint expenses_void_has_reason check ((voided_at is null) = (void_reason is null)),
  constraint expenses_void_reason_length check (char_length(btrim(void_reason)) between 1 and 500)
);

create index expenses_hostel_spent_idx on public.expenses (hostel_id, spent_on desc, created_at desc);
create index expenses_staff_idx on public.expenses (staff_record_id) where staff_record_id is not null;

create or replace function private.expenses_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.spent_on > private.today_ist() then
      raise exception 'An expense date cannot be in the future' using errcode = 'P0001', hint = 'expense_future';
    end if;
    new.recorded_by_name := (select p.full_name from public.profiles p where p.id = new.recorded_by);
    return new;
  end if;
  if old.voided_at is not null and new.void_reason is distinct from old.void_reason then
    raise exception 'This expense is already void' using errcode = 'P0001', hint = 'expense_void';
  end if;
  if old.voided_at is null and new.void_reason is not null then
    new.voided_at := now();
  end if;
  return new;
end;
$$;

create trigger expenses_guard
  before insert or update on public.expenses
  for each row execute function private.expenses_guard();
create trigger expenses_require_account_can_write
  before insert or update or delete on public.expenses
  for each row execute function private.require_account_can_write();

alter table public.expenses enable row level security;
revoke all on public.expenses from anon, authenticated;
grant select on public.expenses to authenticated;
grant insert (hostel_id, category, amount, spent_on, paid_to, mode, reference, note, staff_record_id)
  on public.expenses to authenticated;
grant update (void_reason) on public.expenses to authenticated;

create policy "expenses: members read all but salaries"
  on public.expenses for select to authenticated
  using (hostel_id in (select private.user_owned_hostel_ids())
         or (category <> 'salary' and hostel_id in (select private.user_hostel_ids())));
create policy "expenses: members record all but salaries"
  on public.expenses for insert to authenticated
  with check (hostel_id in (select private.user_owned_hostel_ids())
              or (category <> 'salary' and hostel_id in (select private.user_hostel_ids())));
create policy "expenses: owners void"
  on public.expenses for update to authenticated
  using (hostel_id in (select private.user_owned_hostel_ids()))
  with check (hostel_id in (select private.user_owned_hostel_ids()));

-- Totals for a range. Payments to vendors for complaint jobs are recorded on
-- the complaint, so they are added here under their own heading. Runs as the
-- caller: staff totals leave salaries out because staff cannot read them.
create or replace function public.expense_report(p_hostel_id uuid, p_from date, p_to date)
returns table (category text, entries integer, amount bigint)
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'The start date must be on or before the end date'
      using errcode = 'P0001', hint = 'range_reversed';
  end if;
  return query
    select x.category, count(*)::integer, sum(x.amount)::bigint
      from (
        select e.category, e.amount from public.expenses e
         where e.hostel_id = p_hostel_id and e.voided_at is null and e.spent_on between p_from and p_to
        union all
        select 'vendor_jobs', v.amount from public.vendor_payouts v
         where v.hostel_id = p_hostel_id and v.paid_at between p_from and p_to
      ) x
     group by x.category
     order by 3 desc, 1;
end;
$$;

create or replace function public.expenses_csv(p_hostel_id uuid, p_from date, p_to date)
returns text
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_hostel_id is null or p_hostel_id not in (select private.user_hostel_ids()) then
    raise exception 'You do not have permission to do that' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'The start date must be on or before the end date'
      using errcode = 'P0001', hint = 'range_reversed';
  end if;
  return (
    select 'Date,Category,Paid to,Mode,Reference,Note,Amount (INR),Recorded by,Status' || E'\n'
      || coalesce(string_agg(concat_ws(',',
           to_char(x.day, 'YYYY-MM-DD'), private.csv_field(x.category), private.csv_field(x.paid_to),
           private.csv_field(x.mode), private.csv_field(x.reference), private.csv_field(x.note),
           private.csv_rupees(x.amount), private.csv_field(x.recorded_by), private.csv_field(x.status)),
           E'\n' order by x.day, x.created_at) || E'\n', '')
      from (
        select e.spent_on as day, e.category, coalesce(e.paid_to, s.full_name) as paid_to, e.mode,
               e.reference, e.note, e.amount::bigint as amount, e.recorded_by_name as recorded_by,
               case when e.voided_at is null then 'Paid' else 'Void: ' || e.void_reason end as status,
               e.created_at
          from public.expenses e
          left join public.staff_records s on s.id = e.staff_record_id
         where e.hostel_id = p_hostel_id and e.spent_on between p_from and p_to
        union all
        select v.paid_at, 'vendor_jobs', w.name, v.mode, v.reference, 'Complaint #' || c.number,
               v.amount::bigint, null, 'Paid', v.created_at
          from public.vendor_payouts v
          join public.workers w on w.id = v.worker_id
          join public.complaints c on c.id = v.complaint_id
         where v.hostel_id = p_hostel_id and v.paid_at between p_from and p_to
      ) x
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- All of an owner's hostels side by side
-- ---------------------------------------------------------------------------
create or replace function public.branch_report(p_from date, p_to date)
returns table (
  hostel_id uuid, hostel_name text, total_beds integer, occupied_beds integer, vacant_beds integer,
  billed bigint, collected bigint, outstanding bigint, overdue bigint, spent bigint,
  open_complaints integer, overdue_complaints integer
)
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'The start date must be on or before the end date'
      using errcode = 'P0001', hint = 'range_reversed';
  end if;
  return query
    select h.id, h.name, coalesce(o.total_beds, 0), coalesce(o.occupied_beds, 0),
           coalesce(o.vacant_beds, 0), m.billed, m.collected, m.outstanding, m.overdue,
           coalesce((select sum(e.amount) from public.expense_report(h.id, p_from, p_to) e), 0)::bigint,
           coalesce(c.open, 0), coalesce(c.late, 0)
      from public.hostels h
      left join public.hostel_occupancy o on o.hostel_id = h.id
      cross join lateral public.dashboard_money(h.id, p_from, p_to) m
      left join lateral (
        select count(*)::integer as open,
               (count(*) filter (where l.target_state = 'overdue'))::integer as late
          from public.complaint_list l
         where l.hostel_id = h.id and l.status not in ('resolved', 'closed')
      ) c on true
     where h.id in (select private.user_owned_hostel_ids()) and h.status = 'active'
     order by h.name;
end;
$$;

revoke execute on function private.require_owned_hostel(uuid),
  private.set_staff_access(uuid, boolean, uuid), private.invite_staff(uuid, text, text, text),
  private.revoke_staff_invitation(uuid), private.staff_invitation(text),
  private.accept_staff_invitation(text, uuid), private.expenses_guard() from public;
revoke execute on function public.set_staff_access(uuid, boolean, uuid),
  public.invite_staff(uuid, text, text, text), public.revoke_staff_invitation(uuid),
  public.expense_report(uuid, date, date), public.expenses_csv(uuid, date, date),
  public.branch_report(date, date) from public, anon;
revoke execute on function public.staff_invitation(text), public.accept_staff_invitation(text, uuid)
  from public, anon, authenticated;
grant execute on function private.set_staff_access(uuid, boolean, uuid),
  private.invite_staff(uuid, text, text, text), private.revoke_staff_invitation(uuid)
  to authenticated;
grant execute on function private.staff_invitation(text), public.staff_invitation(text),
  private.accept_staff_invitation(text, uuid), public.accept_staff_invitation(text, uuid)
  to service_role;

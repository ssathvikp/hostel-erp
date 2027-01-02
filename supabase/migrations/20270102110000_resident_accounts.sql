-- Residents sign in with a username and password, alongside the private link.
--
-- The office makes the account. The resident chooses the password themselves,
-- through a set-up link that works once, so nobody at the hostel sees it.
-- A sign-in opens the same page as the private link: each session has a
-- temporary page key that every resident_home_* function accepts where it
-- accepts a link's token. The key is not the secret in the cookie, dies with
-- the session, and the page shows nothing without the cookie.
--
-- Nothing here is readable directly: the office and the server go through the
-- functions below.

set check_function_bodies = off;

create table private.resident_accounts (
  resident_id uuid primary key references public.residents (id) on delete cascade,
  -- Unique in every hostel, because the sign-in page does not ask which one.
  username text not null unique,
  password_hash text,
  password_set_at timestamptz,
  -- The private link the password was chosen from, if it was. Replacing that
  -- link removes the password too: whoever had the link could have chosen it.
  password_link_id uuid,
  setup_hash text unique,
  setup_expires_at timestamptz,
  turned_off_at timestamptz,
  last_sign_in_at timestamptz,
  created_at timestamptz not null default now(),

  constraint resident_accounts_username_format
    check (username ~ '^[a-z0-9]+(-[a-z0-9]+)+$' and char_length(username) <= 80),
  constraint resident_accounts_password_whole
    check ((password_hash is null) = (password_set_at is null)),
  constraint resident_accounts_setup_whole
    check ((setup_hash is null) = (setup_expires_at is null))
);
comment on table private.resident_accounts is
  'A resident''s username and hashed password. Reached only through functions.';

create table private.resident_account_sessions (
  session_hash text primary key,
  page_hash text not null unique,
  resident_id uuid not null references private.resident_accounts (resident_id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index resident_account_sessions_resident_idx
  on private.resident_account_sessions (resident_id);

-- What was typed and where from are kept only as hashes: people type
-- passwords into the username box.
create table private.resident_sign_in_attempts (
  id bigint generated always as identity primary key,
  username_hash text not null,
  address_hash text not null,
  succeeded boolean not null,
  attempted_at timestamptz not null default now()
);
create index resident_sign_in_attempts_username_idx
  on private.resident_sign_in_attempts (username_hash, attempted_at);
create index resident_sign_in_attempts_address_idx
  on private.resident_sign_in_attempts (address_hash, attempted_at);

alter table private.resident_accounts enable row level security;
alter table private.resident_account_sessions enable row level security;
alter table private.resident_sign_in_attempts enable row level security;
revoke all on private.resident_accounts, private.resident_account_sessions,
  private.resident_sign_in_attempts from public, anon, authenticated, service_role;

create or replace function private.sha256_hex(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$ select encode(extensions.digest(coalesce(p_text, ''), 'sha256'), 'hex'); $$;

-- ---------------------------------------------------------------------------
-- The page behind a link or a session
-- ---------------------------------------------------------------------------
-- Where a resident is staying today. No row for one who has left, been
-- blocked or erased, or whose hostel is not active.
create or replace function private.resident_stay(p_resident_id uuid)
returns table (
  hostel_id uuid, hostel_name text, reporting boolean, resident_id uuid, full_name text,
  room_id uuid, room_number text, bed_label text, since date
)
language sql
stable
security definer
set search_path = ''
as $$
  select h.id, h.name::text, h.resident_complaints_enabled, r.id, r.full_name::text,
         rm.id, rm.room_number::text, b.bed_label::text, a.start_date
    from public.residents r
    join public.hostels h on h.id = r.hostel_id and h.status = 'active'
    join public.allocations a on a.resident_id = r.id
     and a.start_date <= private.today_ist()
     and (a.end_date is null or a.end_date >= private.today_ist())
    join public.rooms rm on rm.id = a.room_id
    join public.beds b on b.id = a.bed_id
   where r.id = p_resident_id and r.status in ('active', 'notice') and r.erased_at is null
   limit 1;
$$;

-- As before, and for the page key of a live session.
create or replace function private.resident_by_link(p_token text)
returns table (
  hostel_id uuid, hostel_name text, reporting boolean, resident_id uuid, full_name text,
  room_id uuid, room_number text, bed_label text, since date
)
language sql
stable
security definer
set search_path = ''
as $$
  select stay.*
    from (
      select l.resident_id from public.resident_links l
       where l.token = p_token and l.revoked_at is null
      union all
      select s.resident_id from private.resident_account_sessions s
        join private.resident_accounts a on a.resident_id = s.resident_id
       where s.page_hash = private.sha256_hex(p_token) and s.expires_at > now()
         and a.turned_off_at is null
    ) who
   cross join lateral private.resident_stay(who.resident_id) stay
   limit 1;
$$;

-- ---------------------------------------------------------------------------
-- The office
-- ---------------------------------------------------------------------------
-- The resident's hostel, for its own owner and staff only.
create or replace function private.require_account_office(p_resident_id uuid, p_writing boolean)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  hostel uuid;
begin
  select r.hostel_id into hostel from public.residents r
   where r.id = p_resident_id and r.erased_at is null
     and r.hostel_id in (select private.user_hostel_ids());
  if hostel is null then
    raise exception 'You do not have permission to do that' using errcode = '42501';
  end if;
  if p_writing and not private.account_can_write(private.owner_of_hostel(hostel)) then
    raise exception 'This account is read-only until its subscription is paid'
      using errcode = 'P0001', hint = 'account_read_only';
  end if;
  return hostel;
end;
$$;

-- "arjun-nair-103-a", or "arjun-nair-103-a-2" if that is taken. The app works
-- the name part out, because names can be in any Indian script.
create or replace function private.free_resident_username(p_resident_id uuid, p_name text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  stay record;
  wanted text;
  candidate text;
  n integer := 1;
begin
  if p_name is null or p_name !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(p_name) > 30 then
    raise exception 'That name cannot be used' using errcode = 'P0001', hint = 'username_name';
  end if;
  select * into stay from private.resident_stay(p_resident_id);
  if stay.resident_id is null then
    raise exception 'Give them a bed first' using errcode = 'P0001', hint = 'account_no_bed';
  end if;
  -- A bed's label starts with its room: "103-A" in room 103 is bed "a".
  wanted := concat_ws('-', p_name,
    nullif(regexp_replace(lower(stay.room_number), '[^a-z0-9]', '', 'g'), ''),
    nullif(regexp_replace(
      lower(case when starts_with(stay.bed_label, stay.room_number || '-')
                 then substr(stay.bed_label, char_length(stay.room_number) + 2)
                 else stay.bed_label end), '[^a-z0-9]', '', 'g'), ''));
  -- Two accounts made at once must not settle on the same name.
  perform pg_advisory_xact_lock(hashtextextended('resident_username', 0));
  candidate := wanted;
  while exists (select 1 from private.resident_accounts a
                 where a.username = candidate and a.resident_id <> p_resident_id) loop
    n := n + 1;
    candidate := wanted || '-' || n;
  end loop;
  return candidate;
end;
$$;

-- What the office sees. Never the password, and no set-up link: only its
-- hash is kept, so the link is shown once, when it is made.
create or replace function private.resident_account(p_resident_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_account_office(p_resident_id, false);
  return (
    select jsonb_build_object(
      'username', a.username,
      'has_password', a.password_hash is not null,
      'password_set_at', a.password_set_at,
      'setup_expires_at', case when a.setup_expires_at > now() then a.setup_expires_at end,
      'is_on', a.turned_off_at is null,
      'last_sign_in_at', a.last_sign_in_at,
      'room_number', stay.room_number,
      'bed_label', stay.bed_label)
      from private.resident_accounts a
      left join lateral private.resident_stay(a.resident_id) stay on true
     where a.resident_id = p_resident_id);
end;
$$;

-- A new set-up link for an account that is on; the earlier one stops. The
-- present password works until the link is used.
create or replace function private.resident_account_setup_link(p_resident_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  setup text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  perform private.require_account_office(p_resident_id, true);
  update private.resident_accounts
     set setup_hash = private.sha256_hex(setup), setup_expires_at = now() + interval '7 days'
   where resident_id = p_resident_id and turned_off_at is null;
  if not found then
    raise exception 'There is no account to set up' using errcode = 'P0001', hint = 'account_missing';
  end if;
  return setup;
end;
$$;

create or replace function private.create_resident_account(p_resident_id uuid, p_name text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_account_office(p_resident_id, true);
  insert into private.resident_accounts (resident_id, username)
  values (p_resident_id, private.free_resident_username(p_resident_id, p_name))
  on conflict (resident_id) do nothing;
  if not found then
    raise exception 'They already have an account' using errcode = 'P0001', hint = 'account_exists';
  end if;
  return private.resident_account_setup_link(p_resident_id);
end;
$$;

-- Turning it off signs them out everywhere and stops a set-up link.
create or replace function private.turn_resident_account(p_resident_id uuid, p_on boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_account_office(p_resident_id, true);
  update private.resident_accounts
     set turned_off_at = case when p_on then null else coalesce(turned_off_at, now()) end,
         setup_hash = case when p_on then setup_hash end,
         setup_expires_at = case when p_on then setup_expires_at end
   where resident_id = p_resident_id;
  if not found then
    raise exception 'There is no account' using errcode = 'P0001', hint = 'account_missing';
  end if;
  if not p_on then
    delete from private.resident_account_sessions where resident_id = p_resident_id;
  end if;
end;
$$;

create or replace function private.update_resident_username(p_resident_id uuid, p_name text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  fresh text;
begin
  perform private.require_account_office(p_resident_id, true);
  update private.resident_accounts
     set username = private.free_resident_username(p_resident_id, p_name)
   where resident_id = p_resident_id
  returning username into fresh;
  if fresh is null then
    raise exception 'There is no account' using errcode = 'P0001', hint = 'account_missing';
  end if;
  return fresh;
end;
$$;

-- ---------------------------------------------------------------------------
-- Passwords and sessions
-- ---------------------------------------------------------------------------
-- bcrypt reads only 72 bytes, which is 24 Tamil letters, so it gets a digest
-- of the whole password.
create or replace function private.hash_resident_password(p_password text, p_salt text)
returns text
language sql
set search_path = ''
as $$ select extensions.crypt(private.sha256_hex(p_password), p_salt); $$;

create or replace function private.check_new_resident_password(p_resident_id uuid, p_password text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  plain text := regexp_replace(lower(coalesce(p_password, '')), '[^[:alnum:]]', '', 'g');
  known record;
begin
  if char_length(coalesce(p_password, '')) < 8 then
    raise exception 'Too short' using errcode = 'P0001', hint = 'password_short';
  end if;
  if char_length(p_password) > 200 then
    raise exception 'Too long' using errcode = 'P0001', hint = 'password_long';
  end if;
  select a.username, r.phone, lower(r.full_name) as full_name into known
    from private.resident_accounts a join public.residents r on r.id = a.resident_id
   where a.resident_id = p_resident_id;
  -- Only numbers covers phone numbers and birthdays. A name or a common word
  -- with numbers around it is what people try first.
  if plain ~ '^[0-9]*$' or plain ~ '^(.)\1*$'
     or plain = replace(known.username, '-', '')
     or strpos(plain, known.phone) > 0
     or exists (
       select 1 from unnest(
           string_to_array(known.username, '-')
           || regexp_split_to_array(known.full_name, '\s+')
           || regexp_replace(known.full_name, '[^[:alnum:]]', '', 'g')
           || array['password', 'passwd', 'pass', 'qwerty', 'qwertyuiop', 'asdfghjkl', 'abc', 'abcd',
                    'abcdefgh', 'iloveyou', 'welcome', 'admin', 'hostel', 'resident', 'room',
                    'india', 'letmein', 'krishna', 'sairam', 'omsairam', 'jaishriram', 'test',
                    'user', 'login']) word
        where word <> '' and strpos(plain, word) > 0
          and regexp_replace(replace(plain, word, ''), '[0-9]', '', 'g') = '')
  then
    raise exception 'Too easy to guess' using errcode = 'P0001', hint = 'password_easy';
  end if;
end;
$$;

create or replace function private.start_resident_session(p_resident_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  session text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  delete from private.resident_account_sessions s
   where s.resident_id = p_resident_id and s.expires_at < now();
  -- The server works the page key out of the session in the same way.
  insert into private.resident_account_sessions (session_hash, page_hash, resident_id, expires_at)
  values (private.sha256_hex(session),
          private.sha256_hex(left(private.sha256_hex('page:' || session), 48)),
          p_resident_id, now() + interval '30 days');
  update private.resident_accounts set last_sign_in_at = now() where resident_id = p_resident_id;
  return session;
end;
$$;

-- Saves a password and signs out every phone.
create or replace function private.save_resident_password(
  p_resident_id uuid, p_password text, p_link_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.check_new_resident_password(p_resident_id, p_password);
  update private.resident_accounts
     set password_hash = private.hash_resident_password(p_password, extensions.gen_salt('bf', 10)),
         password_set_at = now(), password_link_id = p_link_id,
         setup_hash = null, setup_expires_at = null
   where resident_id = p_resident_id;
  delete from private.resident_account_sessions where resident_id = p_resident_id;
end;
$$;

-- Who a set-up link is for, without using it up: chat apps open links to
-- show a preview.
create or replace function private.resident_setup(p_setup text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('username', a.username, 'hostel_name', stay.hostel_name,
                            'resident_name', split_part(stay.full_name, ' ', 1))
    from private.resident_accounts a
   cross join lateral private.resident_stay(a.resident_id) stay
   where a.setup_hash = private.sha256_hex(p_setup) and a.setup_expires_at > now()
     and a.turned_off_at is null;
$$;

create or replace function private.resident_finish_setup(p_setup text, p_password text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  who uuid;
begin
  select a.resident_id into who from private.resident_accounts a
   where a.setup_hash = private.sha256_hex(p_setup) and a.setup_expires_at > now()
     and a.turned_off_at is null
     for update;
  if who is null or not exists (select 1 from private.resident_stay(who)) then
    raise exception 'This link no longer works' using errcode = 'P0001', hint = 'setup_dead';
  end if;
  perform private.save_resident_password(who, p_password, null);
  return private.start_resident_session(who);
end;
$$;

-- Returns the outcome instead of raising, since an exception would undo the
-- count of wrong tries. The answer is 'wrong' for an unknown username, a
-- wrong password, and an account that is off or whose resident has left, and
-- each does the same slow hash.
--
-- In 15 minutes: 5 wrong tries for a username from one address, or 30 from an
-- address for any. 20 for a username from everywhere also wait, except from an
-- address it signed in from before, so a stranger cannot keep the resident
-- out of their usual place.
create or replace function private.resident_sign_in(
  p_username text, p_password text, p_address_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  typed text := lower(btrim(coalesce(p_username, '')));
  name_hash text := private.sha256_hex(typed);
  address text := coalesce(p_address_hash, '');
  since timestamptz := now() - interval '15 minutes';
  account private.resident_accounts;
  matched boolean;
begin
  -- Tries made at once count each other. Always in this order.
  perform pg_advisory_xact_lock(hashtextextended('resident_sign_in:' || name_hash, 0));
  perform pg_advisory_xact_lock(hashtextextended('resident_sign_in_from:' || address, 0));
  delete from private.resident_sign_in_attempts t
   where t.attempted_at < now() - case when t.succeeded then interval '30 days' else interval '1 day' end;

  if (select count(*) from private.resident_sign_in_attempts t
       where t.address_hash = address and not t.succeeded and t.attempted_at > since) >= 30
     or (select count(*) from private.resident_sign_in_attempts t
          where t.username_hash = name_hash and t.address_hash = address
            and not t.succeeded and t.attempted_at > since) >= 5
     or ((select count(*) from private.resident_sign_in_attempts t
           where t.username_hash = name_hash and not t.succeeded and t.attempted_at > since) >= 20
         and not exists (select 1 from private.resident_sign_in_attempts t
                          where t.username_hash = name_hash and t.address_hash = address
                            and t.succeeded))
  then
    return jsonb_build_object('status', 'locked');
  end if;

  select a.* into account from private.resident_accounts a
   where a.username = typed and a.turned_off_at is null and a.password_hash is not null
     and exists (select 1 from private.resident_stay(a.resident_id));
  matched := private.hash_resident_password(
    p_password, coalesce(account.password_hash, extensions.gen_salt('bf', 10)))
    = account.password_hash;
  if matched is not true then
    insert into private.resident_sign_in_attempts (username_hash, address_hash, succeeded)
    values (name_hash, address, false);
    return jsonb_build_object('status', 'wrong');
  end if;

  delete from private.resident_sign_in_attempts t
   where t.username_hash = name_hash and t.address_hash = address;
  insert into private.resident_sign_in_attempts (username_hash, address_hash, succeeded)
  values (name_hash, address, true);
  return jsonb_build_object('status', 'ok',
    'session', private.start_resident_session(account.resident_id));
end;
$$;

create or replace function private.resident_sign_out(p_session text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.resident_account_sessions where session_hash = private.sha256_hex(p_session);
$$;

-- How this page was opened: by the private 'link', by the 'session' in the
-- cookie, or 'elsewhere', a session's page address opened without its cookie.
-- Null when the page does not work at all. With it, the privacy consent they
-- gave, or when they last withdrew one.
create or replace function private.resident_home_account(p_token text, p_session text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
      'via', case when s.session_hash is null then 'link'
                  when s.session_hash = private.sha256_hex(p_session) then 'session'
                  else 'elsewhere' end,
      'username', case when a.turned_off_at is null then a.username end,
      'password_set_at', a.password_set_at,
      'consent', (select jsonb_build_object('version', c.notice_version, 'given_at', c.given_at)
                    from public.resident_consents c
                   where c.resident_id = me.resident_id and c.withdrawn_at is null
                   order by c.given_at desc limit 1),
      'consent_withdrawn_at', (select max(c.withdrawn_at) from public.resident_consents c
                                where c.resident_id = me.resident_id))
    from private.resident_by_link(p_token) me
    left join private.resident_accounts a on a.resident_id = me.resident_id
    left join private.resident_account_sessions s on s.page_hash = private.sha256_hex(p_token);
$$;

-- From their own page. The private link alone is enough, as it already opens
-- everything; a phone left signed in must know the present password.
create or replace function private.resident_home_password(
  p_token text, p_session text, p_current text, p_password text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me record;
  opened text := private.resident_home_account(p_token, p_session) ->> 'via';
  account private.resident_accounts;
  tries text;
begin
  select * into me from private.require_resident_link(p_token, false);
  if opened = 'elsewhere' then
    raise exception 'Sign in again' using errcode = 'P0001', hint = 'resident_link';
  end if;
  select a.* into account from private.resident_accounts a
   where a.resident_id = me.resident_id and a.turned_off_at is null for update;
  if account.resident_id is null then
    raise exception 'There is no account' using errcode = 'P0001', hint = 'account_missing';
  end if;
  if opened = 'link' then
    perform private.save_resident_password(me.resident_id, p_password,
      (select l.id from public.resident_links l where l.token = p_token));
    return jsonb_build_object('status', 'ok');
  end if;

  tries := private.sha256_hex('change:' || me.resident_id);
  if (select count(*) from private.resident_sign_in_attempts t
       where t.username_hash = tries and t.attempted_at > now() - interval '15 minutes') >= 5 then
    return jsonb_build_object('status', 'locked');
  end if;
  if private.hash_resident_password(p_current, account.password_hash) is distinct from account.password_hash then
    insert into private.resident_sign_in_attempts (username_hash, address_hash, succeeded)
    values (tries, '', false);
    return jsonb_build_object('status', 'wrong');
  end if;
  perform private.save_resident_password(me.resident_id, p_password, null);
  return jsonb_build_object('status', 'ok',
    'session', private.start_resident_session(me.resident_id));
end;
$$;

-- ---------------------------------------------------------------------------
-- Leaving, erasure and replaced links
-- ---------------------------------------------------------------------------
-- The page checks the stay on every call, so it stops at once by itself. This
-- also forgets the phones, so a later stay starts with a new sign-in.
create or replace function private.resident_account_left()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  who uuid;
begin
  if tg_table_name = 'residents' then
    who := new.id;
  else
    who := new.resident_id;
  end if;
  delete from private.resident_account_sessions where resident_id = who;
  update private.resident_accounts set setup_hash = null, setup_expires_at = null
   where resident_id = who and setup_hash is not null;
  return null;
end;
$$;
create trigger residents_end_sign_in
  after update of status on public.residents
  for each row when (new.status not in ('active', 'notice') and new.status is distinct from old.status)
  execute function private.resident_account_left();
create trigger allocations_end_sign_in
  after update of end_date on public.allocations
  for each row when (old.end_date is null and new.end_date is not null
                     and new.vacate_reason <> 'transferred' and new.end_date < private.today_ist())
  execute function private.resident_account_left();

create or replace function private.residents_erase_account()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from private.resident_sign_in_attempts t
   where t.username_hash = private.sha256_hex('change:' || new.id)
      or t.username_hash = (select private.sha256_hex(a.username)
                              from private.resident_accounts a where a.resident_id = new.id);
  delete from private.resident_accounts where resident_id = new.id;
  return null;
end;
$$;
create trigger residents_erase_account
  after update of erased_at on public.residents
  for each row when (old.erased_at is null and new.erased_at is not null)
  execute function private.residents_erase_account();

-- A link is replaced when a phone is lost or the link got around.
create or replace function private.resident_link_replaced()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from private.resident_account_sessions where resident_id = new.resident_id;
  update private.resident_accounts
     set password_hash = null, password_set_at = null, password_link_id = null
   where resident_id = new.resident_id and password_link_id = new.id;
  return null;
end;
$$;
create trigger resident_links_end_sign_in
  after update of revoked_at on public.resident_links
  for each row when (old.revoked_at is null and new.revoked_at is not null)
  execute function private.resident_link_replaced();

-- ---------------------------------------------------------------------------
-- Phone notifications for someone who signed in
-- ---------------------------------------------------------------------------
-- Tied to the session, so signing out ends them. Their token is the word
-- "me": /home/me opens the page of whoever is signed in on that phone.
alter table private.push_subscriptions
  add column resident_session text
    references private.resident_account_sessions (session_hash) on delete cascade,
  drop constraint push_subscriptions_one_owner,
  add constraint push_subscriptions_one_owner check (
    num_nonnulls(link_id, user_id, resident_session) = 1
    and (user_id is null) = (session_id is null));
create index push_subscriptions_resident_session_idx
  on private.push_subscriptions (resident_session);

create or replace function private.push_save(
  p_endpoint text, p_p256dh text, p_auth text, p_language text,
  p_link_id uuid, p_user_id uuid, p_session_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.push_subscriptions as s
         (endpoint, p256dh, auth, language, link_id, user_id, session_id)
  values (p_endpoint, p_p256dh, p_auth, p_language, p_link_id, p_user_id, p_session_id)
  on conflict (endpoint) do update
     set p256dh = excluded.p256dh, auth = excluded.auth, language = excluded.language,
         link_id = excluded.link_id, user_id = excluded.user_id,
         session_id = excluded.session_id, resident_session = null, created_at = now();
  delete from private.push_subscriptions
   where id in (
     select id from private.push_subscriptions
      where link_id = p_link_id or user_id = p_user_id
      order by created_at desc, id offset 5
   );
end;
$$;

create or replace function private.resident_home_push_on(
  p_token text, p_endpoint text, p_p256dh text, p_auth text, p_language text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  signed_in text := (select s.session_hash from private.resident_account_sessions s
                      where s.page_hash = private.sha256_hex(p_token));
begin
  perform private.require_resident_link(p_token, false);
  if signed_in is null then
    perform private.push_save(p_endpoint, p_p256dh, p_auth, p_language,
      (select l.id from public.resident_links l where l.token = p_token), null, null);
    return;
  end if;
  delete from private.push_subscriptions
   where endpoint = p_endpoint or resident_session = signed_in;
  insert into private.push_subscriptions (endpoint, p256dh, auth, language, resident_session)
  values (p_endpoint, p_p256dh, p_auth, p_language, signed_in);
end;
$$;

create or replace function private.resident_home_push_off(p_token text, p_endpoint text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.push_subscriptions s
   where s.endpoint = p_endpoint
     and (s.link_id in (select l.id from public.resident_links l where l.token = p_token)
          or s.resident_session in (select x.session_hash from private.resident_account_sessions x
                                     where x.page_hash = private.sha256_hex(p_token)));
$$;

create or replace function private.resident_home_push_is_on(p_token text, p_endpoint text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from private.push_subscriptions s
     where s.endpoint = p_endpoint
       and (s.link_id in (select l.id from public.resident_links l
                           where l.token = p_token and l.revoked_at is null)
            or s.resident_session in (select x.session_hash from private.resident_account_sessions x
                                       where x.page_hash = private.sha256_hex(p_token)
                                         and x.expires_at > now())));
$$;

create or replace function private.push_residents(p_hostel_id uuid, p_resident_id uuid)
returns table (id uuid, endpoint text, p256dh text, auth text, language text, hostel_name text, token text)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.endpoint, s.p256dh, s.auth, s.language, me.hostel_name, l.token
    from public.resident_links l
    join private.push_subscriptions s on s.link_id = l.id
   cross join lateral private.resident_by_link(l.token) me
   where l.hostel_id = p_hostel_id and l.revoked_at is null
     and (p_resident_id is null or l.resident_id = p_resident_id)
  union all
  select s.id, s.endpoint, s.p256dh, s.auth, s.language, me.hostel_name, 'me'
    from private.resident_account_sessions x
    join private.push_subscriptions s on s.resident_session = x.session_hash
    join private.resident_accounts a on a.resident_id = x.resident_id and a.turned_off_at is null
   cross join lateral private.resident_stay(x.resident_id) me
   where me.hostel_id = p_hostel_id and x.expires_at > now()
     and (p_resident_id is null or x.resident_id = p_resident_id);
$$;

select cron.schedule('purge-resident-sign-ins', '44 3 * * *', $$
  delete from private.resident_account_sessions where expires_at < now();
  delete from private.resident_sign_in_attempts
   where attempted_at < now() - case when succeeded then interval '30 days' else interval '1 day' end;
  update private.resident_accounts set setup_hash = null, setup_expires_at = null
   where setup_expires_at < now();
$$);

-- ---------------------------------------------------------------------------
-- Privileges: the office's functions for signed-in members, the resident's
-- for the server alone
-- ---------------------------------------------------------------------------
revoke all on function private.sha256_hex(text), private.resident_stay(uuid),
  private.require_account_office(uuid, boolean), private.free_resident_username(uuid, text),
  private.resident_account(uuid), private.resident_account_setup_link(uuid),
  private.create_resident_account(uuid, text), private.turn_resident_account(uuid, boolean),
  private.update_resident_username(uuid, text), private.hash_resident_password(text, text),
  private.check_new_resident_password(uuid, text), private.start_resident_session(uuid),
  private.save_resident_password(uuid, text, uuid), private.resident_setup(text),
  private.resident_finish_setup(text, text), private.resident_sign_in(text, text, text),
  private.resident_sign_out(text), private.resident_home_account(text, text),
  private.resident_home_password(text, text, text, text), private.resident_account_left(),
  private.residents_erase_account(), private.resident_link_replaced() from public;
grant execute on function private.resident_account(uuid), private.resident_account_setup_link(uuid),
  private.create_resident_account(uuid, text), private.turn_resident_account(uuid, boolean),
  private.update_resident_username(uuid, text) to authenticated;
grant execute on function private.resident_setup(text), private.resident_finish_setup(text, text),
  private.resident_sign_in(text, text, text), private.resident_sign_out(text),
  private.resident_home_account(text, text),
  private.resident_home_password(text, text, text, text) to service_role;

create or replace function public.resident_account(p_resident_id uuid)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select private.resident_account(p_resident_id); $$;
create or replace function public.create_resident_account(p_resident_id uuid, p_name text)
returns text language sql security invoker set search_path = ''
as $$ select private.create_resident_account(p_resident_id, p_name); $$;
create or replace function public.resident_account_setup_link(p_resident_id uuid)
returns text language sql security invoker set search_path = ''
as $$ select private.resident_account_setup_link(p_resident_id); $$;
create or replace function public.turn_resident_account(p_resident_id uuid, p_on boolean)
returns void language sql security invoker set search_path = ''
as $$ select private.turn_resident_account(p_resident_id, p_on); $$;
create or replace function public.update_resident_username(p_resident_id uuid, p_name text)
returns text language sql security invoker set search_path = ''
as $$ select private.update_resident_username(p_resident_id, p_name); $$;
create or replace function public.resident_setup(p_setup text)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select private.resident_setup(p_setup); $$;
create or replace function public.resident_finish_setup(p_setup text, p_password text)
returns text language sql security invoker set search_path = ''
as $$ select private.resident_finish_setup(p_setup, p_password); $$;
create or replace function public.resident_sign_in(p_username text, p_password text, p_address_hash text)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.resident_sign_in(p_username, p_password, p_address_hash); $$;
create or replace function public.resident_sign_out(p_session text)
returns void language sql security invoker set search_path = ''
as $$ select private.resident_sign_out(p_session); $$;
create or replace function public.resident_home_account(p_token text, p_session text)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select private.resident_home_account(p_token, p_session); $$;
create or replace function public.resident_home_password(
  p_token text, p_session text, p_current text, p_password text)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.resident_home_password(p_token, p_session, p_current, p_password); $$;

revoke execute on function public.resident_account(uuid), public.create_resident_account(uuid, text),
  public.resident_account_setup_link(uuid), public.turn_resident_account(uuid, boolean),
  public.update_resident_username(uuid, text), public.resident_setup(text),
  public.resident_finish_setup(text, text), public.resident_sign_in(text, text, text),
  public.resident_sign_out(text), public.resident_home_account(text, text),
  public.resident_home_password(text, text, text, text) from public, anon, authenticated;
grant execute on function public.resident_account(uuid), public.create_resident_account(uuid, text),
  public.resident_account_setup_link(uuid), public.turn_resident_account(uuid, boolean),
  public.update_resident_username(uuid, text) to authenticated;
grant execute on function public.resident_setup(text), public.resident_finish_setup(text, text),
  public.resident_sign_in(text, text, text), public.resident_sign_out(text),
  public.resident_home_account(text, text),
  public.resident_home_password(text, text, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- Withdrawing consent
-- ---------------------------------------------------------------------------
-- The resident withdraws their consent to the privacy notice, as the notice
-- says they can. private.record_consent does this for the office, and only for
-- its members, so the resident needs their own. The rows stay, with both dates.
create or replace function private.resident_home_withdraw_consent(p_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me record;
begin
  select * into me from private.require_resident_link(p_token, false);
  update public.resident_consents set withdrawn_at = now()
   where resident_id = me.resident_id and withdrawn_at is null;
end;
$$;
revoke all on function private.resident_home_withdraw_consent(text) from public;
grant execute on function private.resident_home_withdraw_consent(text) to service_role;
create or replace function public.resident_home_withdraw_consent(p_token text)
returns void language sql security invoker set search_path = ''
as $$ select private.resident_home_withdraw_consent(p_token); $$;
revoke execute on function public.resident_home_withdraw_consent(text)
  from public, anon, authenticated;
grant execute on function public.resident_home_withdraw_consent(text) to service_role;

-- ---------------------------------------------------------------------------
-- Export
-- ---------------------------------------------------------------------------
-- Usernames and dates for the owner's export. Never a hash of anything.
create or replace function private.export_resident_accounts(p_hostel_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'resident_id', a.resident_id, 'username', a.username,
           'created_at', a.created_at, 'password_set_at', a.password_set_at,
           'turned_off_at', a.turned_off_at, 'last_sign_in_at', a.last_sign_in_at)
         order by a.created_at), '[]')
    from private.resident_accounts a
    join public.residents r on r.id = a.resident_id
   where r.hostel_id = p_hostel_id
     and r.hostel_id in (select private.user_owned_hostel_ids());
$$;
revoke all on function private.export_resident_accounts(uuid) from public;
grant execute on function private.export_resident_accounts(uuid) to authenticated;

-- As before, with residents' usernames.
create or replace function public.export_hostel_data(p_hostel_id uuid)
returns jsonb
language plpgsql
security invoker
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
    'gateway_settlements', coalesce((select jsonb_agg(to_jsonb(t)) from public.gateway_settlements t where t.hostel_id = p_hostel_id), '[]')
  )
  -- Two halves: one call takes at most 100 arguments, which is 50 lists.
  || jsonb_build_object(
    'upi_account', (select to_jsonb(t) from public.upi_accounts t where t.hostel_id = p_hostel_id),
    'upi_account_changes', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.upi_account_changes t where t.hostel_id = p_hostel_id), '[]'),
    'upi_claims', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.upi_claims t where t.hostel_id = p_hostel_id), '[]'),
    'resident_messages', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.resident_messages t where t.hostel_id = p_hostel_id), '[]'),
    'resident_message_recipients', coalesce((select jsonb_agg(to_jsonb(t)) from public.resident_message_recipients t where t.hostel_id = p_hostel_id), '[]'),
    'staff_attendance', coalesce((select jsonb_agg(to_jsonb(t) order by t.day) from public.staff_attendance t where t.hostel_id = p_hostel_id), '[]'),
    'complaint_categories', coalesce((select jsonb_agg(to_jsonb(t)) from public.complaint_categories t where t.hostel_id = p_hostel_id), '[]'),
    'complaint_targets', coalesce((select jsonb_agg(to_jsonb(t)) from public.complaint_targets t where t.hostel_id = p_hostel_id), '[]'),
    'complaint_attachments', coalesce((select jsonb_agg(to_jsonb(t)) from public.complaint_attachments t where t.hostel_id = p_hostel_id), '[]'),
    'maintenance_schedules', coalesce((select jsonb_agg(to_jsonb(t)) from public.maintenance_schedules t where t.hostel_id = p_hostel_id), '[]'),
    'hostel_notices', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.hostel_notices t where t.hostel_id = p_hostel_id), '[]'),
    'resident_threads', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.resident_threads t where t.hostel_id = p_hostel_id), '[]'),
    'resident_thread_messages', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.resident_thread_messages t where t.hostel_id = p_hostel_id), '[]'),
    'leaving_notices', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.leaving_notices t where t.hostel_id = p_hostel_id), '[]'),
    'message_settings', coalesce((select jsonb_agg(to_jsonb(t) order by t.hostel_id) from public.message_settings t where t.hostel_id = p_hostel_id), '[]'),
    'staff_records', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.staff_records t where t.hostel_id = p_hostel_id), '[]'),
    'expenses', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.expenses t where t.hostel_id = p_hostel_id), '[]'),
    'enquiries', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.enquiries t where t.hostel_id = p_hostel_id), '[]'),
    'visitors', coalesce((select jsonb_agg(to_jsonb(t) order by t.came_at) from public.visitors t where t.hostel_id = p_hostel_id), '[]'),
    'meal_menus', coalesce((select jsonb_agg(to_jsonb(t) order by t.weekday) from public.meal_menus t where t.hostel_id = p_hostel_id), '[]'),
    'meal_attendance', coalesce((select jsonb_agg(to_jsonb(t) order by t.meal_date) from public.meal_attendance t where t.hostel_id = p_hostel_id), '[]'),
    'night_attendance', coalesce((select jsonb_agg(to_jsonb(t) order by t.night) from public.night_attendance t where t.hostel_id = p_hostel_id), '[]'),
    'resident_accounts', private.export_resident_accounts(p_hostel_id),
    'resident_consents', coalesce((select jsonb_agg(to_jsonb(t) order by t.given_at) from public.resident_consents t where t.hostel_id = p_hostel_id), '[]'),
    'workers', coalesce((select jsonb_agg(to_jsonb(w)) from public.workers w
                          join public.worker_hostels wh on wh.worker_id = w.id and wh.hostel_id = p_hostel_id), '[]'),
    'vendor_payouts', coalesce((select jsonb_agg(to_jsonb(t)) from public.vendor_payouts t where t.hostel_id = p_hostel_id), '[]')
  ) into result;

  perform private.record_data_request('export', p_hostel_id, null, null);
  return result;
end;
$$;

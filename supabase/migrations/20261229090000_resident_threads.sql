-- Conversations between a resident and the hostel, in place of one question
-- and one answer. Each resident has at most two: with the office, which all
-- staff read, and with the owner alone, which staff cannot see, count or open.

create table public.resident_threads (
  id uuid primary key default gen_random_uuid(),
  hostel_id uuid not null references public.hostels (id) on delete cascade,
  resident_id uuid not null,
  audience text not null,
  -- The resident wrote last and nobody has replied or marked it finished.
  waiting boolean not null default false,
  hostel_unread boolean not null default false,
  resident_unread boolean not null default false,
  -- After a PIN reset the resident's page starts afresh, so whoever sets the
  -- new PIN cannot read what was written under the old one.
  resident_sees_from timestamptz not null default '-infinity',
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now(),

  unique (hostel_id, id),
  unique (resident_id, audience),
  constraint resident_threads_resident_fkey foreign key (hostel_id, resident_id)
    references public.residents (hostel_id, id) on delete cascade,
  constraint resident_threads_audience_valid check (audience in ('office', 'owner'))
);
create index resident_threads_hostel_idx
  on public.resident_threads (hostel_id, waiting, last_message_at desc);
create index resident_threads_resident_idx on public.resident_threads (hostel_id, resident_id);

create table public.resident_thread_messages (
  id uuid primary key default gen_random_uuid(),
  hostel_id uuid not null references public.hostels (id) on delete cascade,
  thread_id uuid not null,
  sender text not null,
  -- Who replied for the hostel; empty for the resident.
  sender_name text,
  body text not null,
  photo_path text,
  created_at timestamptz not null default now(),

  constraint resident_thread_messages_thread_fkey foreign key (hostel_id, thread_id)
    references public.resident_threads (hostel_id, id) on delete cascade,
  constraint resident_thread_messages_sender_valid check (sender in ('resident', 'hostel')),
  constraint resident_thread_messages_sender_name check ((sender = 'hostel') = (sender_name is not null)),
  constraint resident_thread_messages_body_length check (char_length(btrim(body)) between 1 and 2000)
);
create index resident_thread_messages_thread_idx
  on public.resident_thread_messages (hostel_id, thread_id, created_at);

create trigger resident_threads_require_account_can_write
  before insert or update on public.resident_threads
  for each row execute function private.require_account_can_write();
create trigger resident_thread_messages_require_account_can_write
  before insert or update on public.resident_thread_messages
  for each row execute function private.require_account_can_write();

alter table public.resident_threads enable row level security;
alter table public.resident_thread_messages enable row level security;
revoke all on public.resident_threads, public.resident_thread_messages from anon, authenticated;
grant select on public.resident_threads, public.resident_thread_messages to authenticated;
create policy "resident threads: office for members, owner for owners"
  on public.resident_threads for select to authenticated
  using ((audience = 'office' and hostel_id in (select private.user_hostel_ids()))
         or hostel_id in (select private.user_owned_hostel_ids()));
-- The threads the reader may see decide the messages, by the policy above.
create policy "resident thread messages: readers of the thread"
  on public.resident_thread_messages for select to authenticated
  using (thread_id in (select t.id from public.resident_threads t));

-- The PIN that opens messages to the owner on the resident's page. Staff can
-- see a resident's link, so the link alone must not open them.
create table private.resident_pins (
  resident_id uuid primary key references public.residents (id) on delete cascade,
  pin_hash text not null,
  failed integer not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now()
);
-- One for each phone the PIN was entered on.
create table private.resident_pin_sessions (
  session_hash text primary key,
  resident_id uuid not null references private.resident_pins (resident_id) on delete cascade,
  expires_at timestamptz not null
);
create index resident_pin_sessions_resident_idx on private.resident_pin_sessions (resident_id);
alter table private.resident_pins enable row level security;
alter table private.resident_pin_sessions enable row level security;
revoke all on private.resident_pins, private.resident_pin_sessions from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Photos: <hostel_id>/<audience>/<message_id>/<file>, written by the server
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('message-photos', 'message-photos', false, 5242880,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
create policy "message-photos: readers of the thread"
  on storage.objects for select to authenticated
  using (bucket_id = 'message-photos' and (
    ((storage.foldername(name))[2] = 'office' and (storage.foldername(name))[1] in
       (select h::text from private.user_hostel_ids() as h))
    or (storage.foldername(name))[1] in
       (select h::text from private.user_owned_hostel_ids() as h)));

create or replace function private.thread_messages_queue_file()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.file_deletions (bucket, path) values ('message-photos', old.photo_path);
  return null;
end;
$$;
create trigger resident_thread_messages_queue_file after delete on public.resident_thread_messages
  for each row when (old.photo_path is not null) execute function private.thread_messages_queue_file();

-- ---------------------------------------------------------------------------
-- The questions asked so far become conversations with the office
-- ---------------------------------------------------------------------------
alter table public.resident_threads disable trigger resident_threads_require_account_can_write;
alter table public.resident_thread_messages
  disable trigger resident_thread_messages_require_account_can_write;
insert into public.resident_threads
  (hostel_id, resident_id, audience, waiting, hostel_unread, last_message_at, created_at)
select q.hostel_id, q.resident_id, 'office', bool_or(q.answer is null), bool_or(q.answer is null),
       max(greatest(q.created_at, q.answered_at)), min(q.created_at)
  from public.resident_queries q group by q.hostel_id, q.resident_id;
insert into public.resident_thread_messages
  (hostel_id, thread_id, sender, sender_name, body, created_at)
select q.hostel_id, t.id, m.sender, m.sender_name, m.body, m.at
  from public.resident_queries q
  join public.resident_threads t on t.resident_id = q.resident_id and t.audience = 'office'
  cross join lateral (values
    ('resident', null, q.question, q.created_at),
    ('hostel', coalesce(q.answered_by_name, 'Hostel office'), q.answer, q.answered_at)
  ) m (sender, sender_name, body, at)
 where m.body is not null;
alter table public.resident_threads enable trigger resident_threads_require_account_can_write;
alter table public.resident_thread_messages
  enable trigger resident_thread_messages_require_account_can_write;

-- ---------------------------------------------------------------------------
-- The hostel's side
-- ---------------------------------------------------------------------------
-- Staff get the same refusal for an owner's conversation as for one that does
-- not exist, so the answer gives nothing away.
create or replace function private.require_thread_reader(p_thread_id uuid)
returns public.resident_threads
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  thread public.resident_threads;
begin
  select * into thread from public.resident_threads t
   where t.id = p_thread_id
     and ((t.audience = 'office' and t.hostel_id in (select private.user_hostel_ids()))
          or t.hostel_id in (select private.user_owned_hostel_ids()));
  if thread.id is null then
    raise exception 'That conversation could not be found'
      using errcode = 'P0001', hint = 'thread_missing';
  end if;
  return thread;
end;
$$;

create or replace function private.add_thread_message(
  p_hostel_id uuid, p_resident_id uuid, p_audience text, p_sender text, p_name text, p_body text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  thread uuid;
  message uuid;
  from_resident boolean := p_sender = 'resident';
begin
  if char_length(btrim(coalesce(p_body, ''))) not between 1 and 2000 then
    raise exception 'Write a message' using errcode = 'P0001', hint = 'message_body';
  end if;
  insert into public.resident_threads as t
    (hostel_id, resident_id, audience, waiting, hostel_unread, resident_unread)
  values (p_hostel_id, p_resident_id, p_audience, from_resident, from_resident, not from_resident)
  on conflict (resident_id, audience) do update
    set waiting = excluded.waiting,
        hostel_unread = excluded.hostel_unread,
        resident_unread = excluded.resident_unread,
        last_message_at = now()
  returning t.id into thread;
  insert into public.resident_thread_messages (hostel_id, thread_id, sender, sender_name, body)
  values (p_hostel_id, thread, p_sender, p_name, btrim(p_body))
  returning id into message;
  return jsonb_build_object('thread_id', thread, 'message_id', message, 'hostel_id', p_hostel_id);
end;
$$;

-- Starts or continues a conversation from a resident's record.
create or replace function private.message_resident(p_resident_id uuid, p_audience text, p_body text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  hostel uuid;
begin
  select r.hostel_id into hostel from public.residents r
   where r.id = p_resident_id and r.erased_at is null
     and ((p_audience = 'office' and r.hostel_id in (select private.user_hostel_ids()))
          or (p_audience = 'owner' and r.hostel_id in (select private.user_owned_hostel_ids())));
  if hostel is null then
    raise exception 'That conversation could not be found'
      using errcode = 'P0001', hint = 'thread_missing';
  end if;
  return private.add_thread_message(
    hostel, p_resident_id, p_audience, 'hostel', private.actor_name(), p_body);
end;
$$;

create or replace function private.mark_thread_read(p_thread_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_thread_reader(p_thread_id);
  update public.resident_threads set hostel_unread = false
   where id = p_thread_id and hostel_unread;
end;
$$;

-- Nothing more to say. The resident's next message opens it again.
create or replace function private.finish_thread(p_thread_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_thread_reader(p_thread_id);
  update public.resident_threads set waiting = false, hostel_unread = false where id = p_thread_id;
end;
$$;

-- For a resident who forgot their PIN. Owners only: a staff member who could
-- do this could read what the resident wrote.
create or replace function private.reset_resident_pin(p_resident_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.residents r where r.id = p_resident_id
                    and r.hostel_id in (select private.user_owned_hostel_ids())) then
    raise exception 'You do not have permission to do that' using errcode = '42501';
  end if;
  delete from private.resident_pins where resident_id = p_resident_id;
  update public.resident_threads set resident_sees_from = now(), resident_unread = false
   where resident_id = p_resident_id and audience = 'owner';
end;
$$;

-- ---------------------------------------------------------------------------
-- The resident's side
-- ---------------------------------------------------------------------------
create or replace function private.start_pin_session(p_resident_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  session text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  update private.resident_pins set failed = 0, locked_until = null
   where resident_id = p_resident_id;
  delete from private.resident_pin_sessions s
   where s.resident_id = p_resident_id and s.expires_at < now();
  insert into private.resident_pin_sessions (session_hash, resident_id, expires_at)
  values (encode(extensions.digest(session, 'sha256'), 'hex'), p_resident_id,
          now() + interval '30 minutes');
  return session;
end;
$$;

create or replace function private.resident_home_set_pin(p_token text, p_pin text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me record;
begin
  select * into me from private.require_resident_link(p_token, false);
  if p_pin is null or p_pin !~ '^[0-9]{4}$' then
    raise exception 'Choose 4 digits' using errcode = 'P0001', hint = 'pin_digits';
  end if;
  if p_pin ~ '^(\d)\1{3}$' or p_pin in ('1234', '4321', '0123') then
    raise exception 'Too easy to guess' using errcode = 'P0001', hint = 'pin_easy';
  end if;
  insert into private.resident_pins (resident_id, pin_hash)
  values (me.resident_id, extensions.crypt(p_pin, extensions.gen_salt('bf', 8)))
  on conflict do nothing;
  if not found then
    raise exception 'A PIN is already set' using errcode = 'P0001', hint = 'pin_exists';
  end if;
  return private.start_pin_session(me.resident_id);
end;
$$;

-- Returns the outcome instead of raising, since an exception would undo the
-- count of wrong tries. Five wrong tries wait an hour; ten need the owner.
create or replace function private.resident_home_enter_pin(p_token text, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me record;
  pin private.resident_pins;
begin
  select * into me from private.require_resident_link(p_token, false);
  select * into pin from private.resident_pins p where p.resident_id = me.resident_id for update;
  if pin.resident_id is null then
    return jsonb_build_object('status', 'unset');
  end if;
  if pin.failed >= 10 then
    return jsonb_build_object('status', 'blocked');
  end if;
  if pin.locked_until > now() then
    return jsonb_build_object('status', 'locked');
  end if;
  if extensions.crypt(coalesce(p_pin, ''), pin.pin_hash) = pin.pin_hash then
    return jsonb_build_object('status', 'ok', 'session', private.start_pin_session(me.resident_id));
  end if;
  update private.resident_pins
     set failed = failed + 1,
         locked_until = case when failed + 1 = 5 then now() + interval '1 hour' end
   where resident_id = me.resident_id;
  return jsonb_build_object('status', case pin.failed + 1 when 10 then 'blocked'
                                                          when 5 then 'locked' else 'wrong' end);
end;
$$;

-- The resident behind the link, let into this conversation or refused.
create or replace function private.require_thread_resident(
  p_token text, p_audience text, p_session text, p_writing boolean)
returns table (hostel_id uuid, resident_id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me record;
begin
  -- Writing to the office follows the reporting switch. The owner can always
  -- be reached.
  select * into me from private.require_resident_link(p_token, p_writing and p_audience = 'office');
  if p_audience = 'owner' then
    if not exists (
      select 1 from private.resident_pin_sessions s
       where s.resident_id = me.resident_id and s.expires_at > now()
         and s.session_hash = encode(extensions.digest(p_session, 'sha256'), 'hex')
    ) then
      raise exception 'Enter your PIN' using errcode = 'P0001', hint = 'pin_needed';
    end if;
  elsif p_audience is distinct from 'office' then
    raise exception 'Not found' using errcode = 'P0001', hint = 'resident_link';
  end if;
  return query select me.hostel_id, me.resident_id;
end;
$$;

-- The newest 100 messages, oldest first. Opening them marks them read.
create or replace function private.resident_home_thread(
  p_token text, p_audience text, p_session text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me record;
  thread public.resident_threads;
begin
  select * into me from private.require_thread_resident(p_token, p_audience, p_session, false);
  select * into thread from public.resident_threads t
   where t.resident_id = me.resident_id and t.audience = p_audience;
  if thread.resident_unread then
    update public.resident_threads set resident_unread = false where id = thread.id;
  end if;
  return coalesce((
    select jsonb_agg(to_jsonb(m) order by m.created_at, m.id) from (
      select x.id, x.sender, x.sender_name, x.body, x.photo_path, x.created_at
        from public.resident_thread_messages x
       where x.thread_id = thread.id and x.created_at > thread.resident_sees_from
       order by x.created_at desc, x.id desc limit 100
    ) m), '[]'::jsonb);
end;
$$;

create or replace function private.resident_home_send(
  p_token text, p_audience text, p_session text, p_body text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me record;
begin
  select * into me from private.require_thread_resident(p_token, p_audience, p_session, true);
  -- The lock makes messages sent at once count each other.
  perform pg_advisory_xact_lock(hashtextextended('resident_threads:' || me.resident_id::text, 0));
  if (select count(*) from public.resident_thread_messages m
        join public.resident_threads t on t.id = m.thread_id
       where t.resident_id = me.resident_id and m.sender = 'resident'
         and m.created_at > now() - interval '1 day') >= 20 then
    raise exception 'You have sent many messages today'
      using errcode = 'P0001', hint = 'message_limit';
  end if;
  return private.add_thread_message(
    me.hostel_id, me.resident_id, p_audience, 'resident', null, p_body);
end;
$$;

-- Adds the photo to a message the resident has just sent.
create or replace function private.resident_home_message_photo(
  p_token text, p_message_id uuid, p_path text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me record;
begin
  select * into me from private.require_resident_link(p_token, false);
  update public.resident_thread_messages m set photo_path = p_path
    from public.resident_threads t
   where m.id = p_message_id and t.id = m.thread_id and t.resident_id = me.resident_id
     and m.sender = 'resident' and m.photo_path is null
     and m.created_at > now() - interval '10 minutes'
     and p_path like me.hostel_id::text || '/' || t.audience || '/' || p_message_id::text || '/%';
  if not found then
    raise exception 'Not found' using errcode = 'P0001', hint = 'resident_link';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- The page, erasure and the export follow
-- ---------------------------------------------------------------------------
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
    -- Nothing here says whether the owner has written privately: whoever holds
    -- the link sees this, and only the PIN opens those messages.
    'office_unread', exists (
      select 1 from public.resident_threads t
       where t.resident_id = me.resident_id and t.audience = 'office' and t.resident_unread),
    'pin_set', exists (
      select 1 from private.resident_pins p where p.resident_id = me.resident_id)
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
  -- Their messages and photos go with the conversations.
  delete from public.resident_threads where resident_id = new.id;
  delete from private.resident_pins where resident_id = new.id;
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

drop function public.resident_home_ask(text, text);
drop function private.resident_home_ask(text, text);
drop table public.resident_queries;
drop function private.resident_queries_stamp_answer();

create or replace function public.message_resident(p_resident_id uuid, p_audience text, p_body text)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.message_resident(p_resident_id, p_audience, p_body); $$;
create or replace function public.mark_thread_read(p_thread_id uuid)
returns void language sql security invoker set search_path = ''
as $$ select private.mark_thread_read(p_thread_id); $$;
create or replace function public.finish_thread(p_thread_id uuid)
returns void language sql security invoker set search_path = ''
as $$ select private.finish_thread(p_thread_id); $$;
create or replace function public.reset_resident_pin(p_resident_id uuid)
returns void language sql security invoker set search_path = ''
as $$ select private.reset_resident_pin(p_resident_id); $$;
create or replace function public.resident_home_set_pin(p_token text, p_pin text)
returns text language sql security invoker set search_path = ''
as $$ select private.resident_home_set_pin(p_token, p_pin); $$;
create or replace function public.resident_home_enter_pin(p_token text, p_pin text)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.resident_home_enter_pin(p_token, p_pin); $$;
create or replace function public.resident_home_thread(p_token text, p_audience text, p_session text)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.resident_home_thread(p_token, p_audience, p_session); $$;
create or replace function public.resident_home_send(
  p_token text, p_audience text, p_session text, p_body text)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.resident_home_send(p_token, p_audience, p_session, p_body); $$;
create or replace function public.resident_home_message_photo(
  p_token text, p_message_id uuid, p_path text)
returns void language sql security invoker set search_path = ''
as $$ select private.resident_home_message_photo(p_token, p_message_id, p_path); $$;

revoke execute on function
  private.thread_messages_queue_file(), private.require_thread_reader(uuid),
  private.add_thread_message(uuid, uuid, text, text, text, text),
  private.start_pin_session(uuid), private.require_thread_resident(text, text, text, boolean),
  private.message_resident(uuid, text, text), private.mark_thread_read(uuid),
  private.finish_thread(uuid), private.reset_resident_pin(uuid),
  private.resident_home_set_pin(text, text), private.resident_home_enter_pin(text, text),
  private.resident_home_thread(text, text, text), private.resident_home_send(text, text, text, text),
  private.resident_home_message_photo(text, uuid, text),
  public.message_resident(uuid, text, text), public.mark_thread_read(uuid),
  public.finish_thread(uuid), public.reset_resident_pin(uuid),
  public.resident_home_set_pin(text, text), public.resident_home_enter_pin(text, text),
  public.resident_home_thread(text, text, text), public.resident_home_send(text, text, text, text),
  public.resident_home_message_photo(text, uuid, text)
  from public, anon, authenticated;
grant execute on function
  private.message_resident(uuid, text, text), private.mark_thread_read(uuid),
  private.finish_thread(uuid), private.reset_resident_pin(uuid),
  public.message_resident(uuid, text, text), public.mark_thread_read(uuid),
  public.finish_thread(uuid), public.reset_resident_pin(uuid)
  to authenticated;
grant execute on function
  private.resident_home_set_pin(text, text), private.resident_home_enter_pin(text, text),
  private.resident_home_thread(text, text, text), private.resident_home_send(text, text, text, text),
  private.resident_home_message_photo(text, uuid, text),
  public.resident_home_set_pin(text, text), public.resident_home_enter_pin(text, text),
  public.resident_home_thread(text, text, text), public.resident_home_send(text, text, text, text),
  public.resident_home_message_photo(text, uuid, text)
  to service_role;

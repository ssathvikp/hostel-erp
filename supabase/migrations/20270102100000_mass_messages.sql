-- One message to many residents that the app sends by itself: onto each
-- resident's own page, by SMS where the hostel has it, and then by hand on
-- WhatsApp for whoever is left. Two kinds are about money: a reminder before
-- a bill is late, and a message about what is late or only part paid.
--
-- Amounts are read from the bills inside the same transaction that sends, so
-- nobody is asked for money that came in while the page was open.

-- ---------------------------------------------------------------------------
-- What was sent, and what became of it for each person
-- ---------------------------------------------------------------------------
alter table public.resident_messages
  add column kind text not null default 'general',
  -- Made by the page that sends. The same one twice is the same message.
  add column request_id uuid,
  -- Empty for messages that were only ever sent by hand.
  add column sent_at timestamptz,
  add constraint resident_messages_request_key unique (hostel_id, request_id),
  add constraint resident_messages_kind_valid
    check (kind in ('general', 'fee_reminder', 'fee_pending')),
  drop constraint resident_messages_audience_valid,
  add constraint resident_messages_audience_valid
    check (audience in ('everyone', 'floor', 'room', 'owing', 'overdue', 'chosen'));

alter table public.resident_message_recipients
  -- What the message asked for, as it was at that moment.
  add column amount bigint,
  add column due_date date,
  -- Why a chosen person was passed over when it was sent.
  add column left_out text,
  -- Whether they had a link to their page before this message.
  add column had_page boolean,
  add column in_app_at timestamptz,
  add column push_state text,
  -- The dedupe key of their SMS in sms_outbox.
  add column sms_key text,
  add constraint resident_message_recipients_left_out_valid
    check (left_out in ('left', 'paid', 'waiting', 'changed', 'reminded')),
  add constraint resident_message_recipients_push_valid
    check (push_state in ('off', 'trying', 'sent', 'failed')),
  add constraint resident_message_recipients_left_out_unsent
    check (left_out is null or (in_app_at is null and sms_key is null));

-- A message to everyone is not a conversation: it must not fill the inbox,
-- and must not count as the answer to what a resident asked.
alter table public.resident_threads add column mass_only boolean not null default false;
alter table public.resident_thread_messages add column mass boolean not null default false;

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
        mass_only = false,
        last_message_at = now()
  returning t.id into thread;
  insert into public.resident_thread_messages (hostel_id, thread_id, sender, sender_name, body)
  values (p_hostel_id, thread, p_sender, p_name, btrim(p_body))
  returning id into message;
  return jsonb_build_object('thread_id', thread, 'message_id', message, 'hostel_id', p_hostel_id);
end;
$$;

create function private.add_mass_message(
  p_hostel_id uuid, p_resident_id uuid, p_name text, p_body text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  thread uuid;
begin
  insert into public.resident_threads as t
    (hostel_id, resident_id, audience, resident_unread, mass_only)
  values (p_hostel_id, p_resident_id, 'office', true, true)
  on conflict (resident_id, audience) do update set resident_unread = true
  returning t.id into thread;
  insert into public.resident_thread_messages
    (hostel_id, thread_id, sender, sender_name, body, mass)
  values (p_hostel_id, thread, 'hostel', p_name, left(btrim(p_body), 2000), true);
end;
$$;

-- ---------------------------------------------------------------------------
-- Everyone with a bed, and where they stand with their bills
-- ---------------------------------------------------------------------------
-- fee_group is the one fee message that fits a person today:
--   fee_pending   something is late, or part paid with some left
--   fee_reminder  a bill is open and not late yet
--   waiting       all of it is a cheque or UPI payment still to be confirmed
-- Money waiting to be confirmed is taken off, oldest bill first.
create function private.message_people(p_hostel_id uuid)
returns table (
  resident_id uuid, full_name text, room_id uuid, room_number text, floor integer,
  phone text, owed bigint, waiting bigint, fee_group text, fee_amount bigint, fee_due date,
  fee_late boolean, fee_invoice uuid, reminded_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  with open_bills as (
    select b.id, b.resident_id, b.due_date, b.pending_cheques,
           greatest(b.balance - b.pending_cheques, 0) as unpaid,
           b.due_status = 'overdue' as late,
           b.due_status = 'overdue' or b.paid > 0 as chase
      from public.invoice_balances b
     where b.hostel_id = p_hostel_id and b.status = 'issued' and b.balance > 0
  ),
  bills as (
    select o.resident_id, sum(o.unpaid) as unpaid, sum(o.pending_cheques) as cheques,
           coalesce(sum(o.unpaid) filter (where o.chase), 0) as chase,
           min(o.due_date) filter (where o.chase and o.unpaid > 0) as chase_due,
           coalesce(bool_or(o.late and o.unpaid > 0), false) as late,
           min(o.due_date) filter (where not o.chase and o.unpaid > 0) as next_due,
           (array_agg(o.id order by o.due_date, o.id)
             filter (where o.chase and o.unpaid > 0))[1] as chase_invoice,
           (array_agg(o.id order by o.due_date, o.id)
             filter (where not o.chase and o.unpaid > 0))[1] as next_invoice
      from open_bills o group by o.resident_id
  ),
  claims as (
    select c.resident_id, sum(c.amount) as amount
      from public.upi_claims c
     where c.hostel_id = p_hostel_id and c.status = 'waiting' group by c.resident_id
  ),
  reminded as (
    select x.resident_id, max(x.at) as at from (
      select p.resident_id, greatest(p.in_app_at, p.opened_at) as at
        from public.resident_message_recipients p
        join public.resident_messages m on m.id = p.message_id
       where p.hostel_id = p_hostel_id and m.kind <> 'general'
      union all
      select o.resident_id, o.created_at
        from public.sms_outbox o
       where o.hostel_id = p_hostel_id and o.kind in ('fee_due', 'fee_overdue')
         and o.cancelled_at is null and o.resident_id is not null
    ) x
     where (x.at at time zone 'Asia/Kolkata')::date = private.today_ist()
     group by x.resident_id
  ),
  people as (
    select r.id, r.full_name::text as full_name, rm.id as room_id,
           rm.room_number::text as room_number, rm.floor::integer as floor, r.phone::text as phone,
           greatest(coalesce(b.unpaid, 0) - coalesce(c.amount, 0), 0)::bigint as owed,
           (coalesce(c.amount, 0) + coalesce(b.cheques, 0))::bigint as waiting,
           greatest(coalesce(b.chase, 0) - coalesce(c.amount, 0), 0)::bigint as chase,
           b.chase_due, b.late, b.next_due, b.chase_invoice, b.next_invoice, d.at as reminded_at
      from public.residents r
      join public.allocations a on a.resident_id = r.id
       and a.start_date <= private.today_ist()
       and (a.end_date is null or a.end_date >= private.today_ist())
      join public.rooms rm on rm.id = a.room_id
      left join bills b on b.resident_id = r.id
      left join claims c on c.resident_id = r.id
      left join reminded d on d.resident_id = r.id
     where r.hostel_id = p_hostel_id and r.status in ('active', 'notice') and r.erased_at is null
  )
  select p.id, p.full_name, p.room_id, p.room_number, p.floor, p.phone, p.owed, p.waiting,
         case when p.chase > 0 then 'fee_pending'
              when p.owed > 0 then 'fee_reminder'
              when p.waiting > 0 then 'waiting' end,
         case when p.chase > 0 then p.chase when p.owed > 0 then p.owed end,
         case when p.chase > 0 then p.chase_due when p.owed > 0 then p.next_due end,
         p.chase > 0 and p.late,
         case when p.chase > 0 then p.chase_invoice when p.owed > 0 then p.next_invoice end,
         p.reminded_at
    from people p
   order by p.floor, lpad(p.room_number, 20, '0'), p.full_name, p.id;
$$;

-- Whether a person has a way to open their own page.
create function private.resident_has_page(p_resident_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.resident_links l
                  where l.resident_id = p_resident_id and l.revoked_at is null);
$$;

-- For choosing who gets a message. Phone numbers stay in the database.
create function private.mass_message_people(p_hostel_id uuid)
returns table (
  resident_id uuid, full_name text, room_id uuid, room_number text, floor integer,
  has_phone boolean, has_page boolean, owed bigint, waiting bigint, fee_group text,
  fee_amount bigint, fee_due date, fee_late boolean, reminded_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_hostel_member(p_hostel_id);
  return query
    select p.resident_id, p.full_name, p.room_id, p.room_number, p.floor, p.phone is not null,
           private.resident_has_page(p.resident_id),
           p.owed, p.waiting, p.fee_group, p.fee_amount, p.fee_due, p.fee_late, p.reminded_at
      from private.message_people(p_hostel_id) p;
end;
$$;

-- ---------------------------------------------------------------------------
-- Filling it in. The same words as src/features/resident-messages/render.ts.
-- ---------------------------------------------------------------------------
-- 123456700 paise is "₹12,34,567".
create function private.rupees(p_paise bigint)
returns text
language sql
immutable
set search_path = ''
as $$
  select '₹' || case when length(r.whole) > 3
           then regexp_replace(left(r.whole, -3), '(\d)(?=(\d\d)+$)', '\1,', 'g')
                || ',' || right(r.whole, 3)
           else r.whole end
         || case when p_paise % 100 = 0 then '' else '.' || lpad((p_paise % 100)::text, 2, '0') end
    from (select (p_paise / 100)::text as whole) r;
$$;

-- One pass over the text, so a name that contains "{amount}" stays a name.
create function private.fill_message(p_body text, p_values jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select string_agg(coalesce(p_values ->> m.part[1], m.part[1]), '' order by m.position)
    from regexp_matches(p_body, '(\{[a-z]+\}|[^{]+|\{)', 'g')
         with ordinality as m (part, position);
$$;

-- ---------------------------------------------------------------------------
-- Sending
-- ---------------------------------------------------------------------------
-- p_resident_ids are the people the sender saw and agreed to. Each is looked
-- at again: whoever has paid, left, or was reminded today meanwhile is passed
-- over with the reason kept, and nobody is added. p_again names the people to
-- remind a second time today. SMS costs the hostel money: owners only.
create function private.send_mass_message(
  p_hostel_id uuid, p_request_id uuid, p_title text, p_body text, p_kind text, p_audience text,
  p_value text, p_resident_ids uuid[], p_again uuid[], p_sms boolean, p_repeat boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  message uuid;
  sender text := private.actor_name();
  hostel text;
  has_link boolean := strpos(coalesce(p_body, ''), '{link}') > 0;
  person record;
  key text;
  first_key text;
begin
  perform private.require_hostel_member(p_hostel_id);
  if p_sms and p_hostel_id not in (select private.user_owned_hostel_ids()) then
    raise exception 'Only the owner can send SMS' using errcode = '42501';
  end if;
  if p_request_id is null then
    raise exception 'A request id is needed' using errcode = 'P0001', hint = 'message_request';
  end if;
  -- One at a time for each hostel, so two taps or two people cannot both pass
  -- the checks below.
  perform pg_advisory_xact_lock(hashtextextended('mass_message:' || p_hostel_id::text, 0));
  select m.id into message from public.resident_messages m
   where m.hostel_id = p_hostel_id and m.request_id = p_request_id;
  if message is not null then
    return message;
  end if;
  if p_kind = 'general' and not coalesce(p_repeat, false) and exists (
    select 1 from public.resident_messages m
     where m.hostel_id = p_hostel_id and m.kind = 'general' and m.body = btrim(p_body)
       and m.sent_at > now() - interval '10 minutes'
  ) then
    raise exception 'This was just sent' using errcode = 'P0001', hint = 'message_repeat';
  end if;

  select h.name into hostel from public.hostels h where h.id = p_hostel_id;
  insert into public.resident_messages
    (hostel_id, title, body, kind, audience, audience_value, created_by_name, request_id, sent_at)
  values (p_hostel_id, btrim(p_title), btrim(p_body), p_kind, p_audience,
          case when p_audience in ('floor', 'room') then p_value end, sender, p_request_id, now())
  returning id into message;

  for person in
    select r.id, p.full_name, p.room_number, p.phone, p.fee_late, p.fee_invoice,
           case when p_kind = 'general' then p.owed else p.fee_amount end as amount,
           case when p_kind <> 'general' then p.fee_due end as due,
           private.resident_has_page(r.id) as had_page,
           case
             when p.resident_id is null then 'left'
             when (p_kind <> 'general' or p_audience = 'owing') and p.owed = 0
               then case when p.waiting > 0 then 'waiting' else 'paid' end
             when p_kind <> 'general' and p.fee_group <> p_kind then 'changed'
             when p_audience = 'floor' and p.floor::text <> p_value then 'changed'
             when p_audience = 'room' and p.room_id::text <> p_value then 'changed'
             when p_kind <> 'general' and p.reminded_at is not null
                  and r.id <> all (coalesce(p_again, '{}')) then 'reminded'
           end as left_out
      from public.residents r
      left join private.message_people(p_hostel_id) p on p.resident_id = r.id
     where r.hostel_id = p_hostel_id and r.erased_at is null and r.id = any (p_resident_ids)
     order by r.id
  loop
    key := null;
    if person.left_out is null then
      -- The WhatsApp text of a fee message carries the link as well.
      if has_link or p_kind <> 'general' then
        perform private.make_resident_link(person.id, false);
      end if;
      -- A link to their page is of no use on that page.
      if not has_link then
        perform private.add_mass_message(p_hostel_id, person.id, sender,
          private.fill_message(btrim(p_body), jsonb_build_object(
            '{name}', split_part(btrim(regexp_replace(person.full_name, '\s+', ' ', 'g')), ' ', 1),
            '{room}', person.room_number,
            '{amount}', private.rupees(person.amount),
            '{date}', to_char(person.due, 'FMDD Mon YYYY'),
            '{hostel}', hostel)));
      end if;
      if p_sms and p_kind <> 'general' and person.phone is not null then
        -- The same key as the daily reminder, so that one is not sent as well.
        first_key := case when person.fee_late
                          then 'fee_overdue:' || person.id || ':' || private.today_ist()
                          else 'fee_due:' || person.fee_invoice end;
        foreach key in array array[first_key, first_key || ':' || message] loop
          exit when private.queue_sms(
            p_hostel_id, case when person.fee_late then 'fee_overdue' else 'fee_due' end,
            person.phone,
            array[private.sms_rupees(person.amount), left(hostel, 30),
                  to_char(person.due, 'DD Mon YYYY')],
            private.sms_rupees(person.amount)
              || case when person.fee_late then ' overdue since ' else ' due on ' end
              || to_char(person.due, 'DD Mon YYYY'),
            key, person.id, case when not person.fee_late then person.fee_invoice end,
            interval '2 days');
        end loop;
      end if;
    end if;
    insert into public.resident_message_recipients
      (hostel_id, message_id, resident_id, amount, due_date, left_out, had_page, in_app_at, sms_key)
    values (p_hostel_id, message, person.id, person.amount, person.due, person.left_out,
            person.had_page,
            case when person.left_out is null and not has_link then now() end, key);
  end loop;

  if not exists (select 1 from public.resident_message_recipients p
                  where p.message_id = message and p.left_out is null) then
    raise exception 'Nobody to send this to' using errcode = 'P0001', hint = 'message_nobody';
  end if;
  return message;
end;
$$;

-- ---------------------------------------------------------------------------
-- Phone notifications. Only the server calls these.
-- ---------------------------------------------------------------------------
-- Each person is handed out once, so a second call sends nothing.
create function private.mass_message_push_start(p_message_id uuid)
returns table (
  id uuid, endpoint text, p256dh text, auth text, language text, hostel_name text, token text,
  resident_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with mine as (
    update public.resident_message_recipients p
       set push_state = case when exists (
             select 1 from private.push_residents(p.hostel_id, p.resident_id))
           then 'trying' else 'off' end
     where p.message_id = p_message_id and p.in_app_at is not null and p.push_state is null
    returning p.hostel_id, p.resident_id, p.push_state
  )
  select t.id, t.endpoint, t.p256dh, t.auth, t.language, t.hostel_name, t.token, m.resident_id
    from mine m cross join lateral private.push_residents(m.hostel_id, m.resident_id) t
   where m.push_state = 'trying';
end;
$$;

create function private.mass_message_push_done(p_message_id uuid, p_reached uuid[])
returns void
language sql
security definer
set search_path = ''
as $$
  update public.resident_message_recipients p
     set push_state = case when p.resident_id = any (p_reached) then 'sent' else 'failed' end
   where p.message_id = p_message_id and p.push_state = 'trying';
$$;

-- ---------------------------------------------------------------------------
-- The report
-- ---------------------------------------------------------------------------
drop function public.resident_message_sheet(uuid);
drop function private.resident_message_sheet(uuid);
create function private.resident_message_sheet(p_message_id uuid)
returns table (
  resident_id uuid, full_name text, room_number text, phone text, owed bigint,
  link_token text, here boolean, opened_at timestamptz, opened_by_name text,
  skipped_at timestamptz, waiting bigint, fee_group text, fee_amount bigint, fee_due date,
  amount bigint, left_out text, had_page boolean, in_app_at timestamptz, push_state text,
  sms_sent_at timestamptz, sms_cancelled_at timestamptz, sms_expires_at timestamptz,
  sms_attempts integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  hostel uuid := (select m.hostel_id from public.resident_messages m where m.id = p_message_id);
begin
  perform private.require_hostel_member(hostel);
  return query
    select r.id, r.full_name::text, a.room_number, r.phone::text, coalesce(a.owed, 0),
           l.token, a.resident_id is not null, p.opened_at, p.opened_by_name, p.skipped_at,
           coalesce(a.waiting, 0), a.fee_group, a.fee_amount, a.fee_due,
           p.amount, p.left_out, p.had_page, p.in_app_at, p.push_state,
           s.sent_at, s.cancelled_at, s.expires_at, s.attempts
      from public.resident_message_recipients p
      join public.residents r on r.id = p.resident_id
      left join private.message_people(hostel) a on a.resident_id = r.id
      left join public.resident_links l on l.resident_id = r.id and l.revoked_at is null
      left join public.sms_outbox s on s.dedupe_key = p.sms_key
     where p.message_id = p_message_id
     order by a.floor nulls last, lpad(a.room_number, 20, '0'), r.full_name, r.id;
end;
$$;

-- The last 20, with how far each has got.
drop function public.resident_message_list(uuid);
create function public.resident_message_list(p_hostel_id uuid)
returns table (
  id uuid, title text, kind text, audience text, created_by_name text, created_at timestamptz,
  sent_at timestamptz, people bigint, on_page bigint, opened bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select m.id, m.title, m.kind, m.audience, m.created_by_name, m.created_at, m.sent_at,
         n.people, n.on_page, n.opened
    from public.resident_messages m
   cross join lateral (
     select count(*) filter (where p.left_out is null) as people,
            count(p.in_app_at) as on_page, count(p.opened_at) as opened
       from public.resident_message_recipients p where p.message_id = m.id
   ) n
   where m.hostel_id = p_hostel_id
   order by m.created_at desc, m.id
   limit 20;
$$;

-- ---------------------------------------------------------------------------
-- What the API can call
-- ---------------------------------------------------------------------------
create function public.resident_message_sheet(p_message_id uuid)
returns table (
  resident_id uuid, full_name text, room_number text, phone text, owed bigint,
  link_token text, here boolean, opened_at timestamptz, opened_by_name text,
  skipped_at timestamptz, waiting bigint, fee_group text, fee_amount bigint, fee_due date,
  amount bigint, left_out text, had_page boolean, in_app_at timestamptz, push_state text,
  sms_sent_at timestamptz, sms_cancelled_at timestamptz, sms_expires_at timestamptz,
  sms_attempts integer)
language sql stable security invoker set search_path = ''
as $$ select * from private.resident_message_sheet(p_message_id); $$;
create function public.mass_message_people(p_hostel_id uuid)
returns table (
  resident_id uuid, full_name text, room_id uuid, room_number text, floor integer,
  has_phone boolean, has_page boolean, owed bigint, waiting bigint, fee_group text,
  fee_amount bigint, fee_due date, fee_late boolean, reminded_at timestamptz)
language sql stable security invoker set search_path = ''
as $$ select * from private.mass_message_people(p_hostel_id); $$;
create function public.send_mass_message(
  p_hostel_id uuid, p_request_id uuid, p_title text, p_body text, p_kind text, p_audience text,
  p_resident_ids uuid[], p_value text default null, p_again uuid[] default '{}',
  p_sms boolean default false, p_repeat boolean default false)
returns uuid language sql security invoker set search_path = ''
as $$
  select private.send_mass_message(p_hostel_id, p_request_id, p_title, p_body, p_kind, p_audience,
                                   p_value, p_resident_ids, p_again, p_sms, p_repeat);
$$;
create function public.mass_message_push_start(p_message_id uuid)
returns table (
  id uuid, endpoint text, p256dh text, auth text, language text, hostel_name text, token text,
  resident_id uuid)
language sql security invoker set search_path = ''
as $$ select * from private.mass_message_push_start(p_message_id); $$;
create function public.mass_message_push_done(p_message_id uuid, p_reached uuid[])
returns void language sql security invoker set search_path = ''
as $$ select private.mass_message_push_done(p_message_id, p_reached); $$;

revoke execute on function
  private.add_mass_message(uuid, uuid, text, text), private.message_people(uuid),
  private.resident_has_page(uuid),
  private.mass_message_people(uuid), private.rupees(bigint), private.fill_message(text, jsonb),
  private.send_mass_message(uuid, uuid, text, text, text, text, text, uuid[], uuid[], boolean, boolean),
  private.mass_message_push_start(uuid), private.mass_message_push_done(uuid, uuid[]),
  private.resident_message_sheet(uuid),
  public.mass_message_people(uuid),
  public.send_mass_message(uuid, uuid, text, text, text, text, uuid[], text, uuid[], boolean, boolean),
  public.mass_message_push_start(uuid), public.mass_message_push_done(uuid, uuid[]),
  public.resident_message_sheet(uuid), public.resident_message_list(uuid)
  from public, anon, authenticated, service_role;
grant execute on function
  private.mass_message_people(uuid), public.mass_message_people(uuid),
  private.send_mass_message(uuid, uuid, text, text, text, text, text, uuid[], uuid[], boolean, boolean),
  public.send_mass_message(uuid, uuid, text, text, text, text, uuid[], text, uuid[], boolean, boolean),
  private.resident_message_sheet(uuid), public.resident_message_sheet(uuid),
  public.resident_message_list(uuid)
  to authenticated;
grant execute on function
  private.mass_message_push_start(uuid), public.mass_message_push_start(uuid),
  private.mass_message_push_done(uuid, uuid[]), public.mass_message_push_done(uuid, uuid[])
  to service_role;

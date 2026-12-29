-- Four rules found missing when the inbox, notifications, erasure and leaving
-- notices were reviewed together.

-- ---------------------------------------------------------------------------
-- The owner cannot write privately before the resident has a PIN. Staff can
-- see the link, so without a PIN any of them could choose one and read it.
-- ---------------------------------------------------------------------------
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
  if p_audience = 'owner' and not exists (
    select 1 from private.resident_pins p where p.resident_id = p_resident_id
  ) then
    raise exception 'They have not chosen a PIN yet' using errcode = 'P0001', hint = 'pin_unset';
  end if;
  return private.add_thread_message(
    hostel, p_resident_id, p_audience, 'hostel', private.actor_name(), p_body);
end;
$$;

/** Whether private messages can reach a resident. False for everyone but the owner. */
create function private.resident_pin_is_set(p_resident_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from private.resident_pins p join public.residents r on r.id = p.resident_id
     where r.id = p_resident_id and r.hostel_id in (select private.user_owned_hostel_ids()));
$$;
create function public.resident_pin_is_set(p_resident_id uuid)
returns boolean language sql stable security invoker set search_path = ''
as $$ select private.resident_pin_is_set(p_resident_id); $$;

-- ---------------------------------------------------------------------------
-- Confirming is about one notice, not about a date: the resident may have
-- chosen another day since the page was opened.
-- ---------------------------------------------------------------------------
create function private.confirm_leaving(p_notice_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  notice public.leaving_notices;
begin
  select * into notice from public.leaving_notices n
   where n.id = p_notice_id and n.hostel_id in (select private.user_hostel_ids());
  if notice.id is null then
    raise exception 'That resident could not be found'
      using errcode = 'P0001', hint = 'resident_not_found';
  end if;
  -- The same lock as every other change to their notice; then look again.
  perform pg_advisory_xact_lock(hashtextextended('leaving:' || notice.resident_id::text, 0));
  if not exists (select 1 from public.leaving_notices n
                  where n.id = notice.id and n.ended_at is null) then
    raise exception 'They changed it' using errcode = 'P0001', hint = 'leave_changed';
  end if;
  perform private.set_leaving(notice.resident_id, notice.leave_on);
  return notice.resident_id;
end;
$$;
create function public.confirm_leaving(p_notice_id uuid)
returns uuid language sql security invoker set search_path = ''
as $$ select private.confirm_leaving(p_notice_id); $$;

-- ---------------------------------------------------------------------------
-- Rent reminders wait for the morning. The job may be called every few
-- minutes, and the first call of a day would otherwise be at midnight.
-- ---------------------------------------------------------------------------
drop function public.push_rent_reminders();
drop function private.push_rent_reminders();

/**
 * Residents with rent due in three days, due today, or three days late, and
 * nothing waiting for the hostel to confirm. Once a day, between 8 in the
 * morning and 9 at night in India: any other call returns nobody. Also clears
 * browsers that can no longer be reached.
 */
create function private.push_rent_reminders(p_now timestamptz)
returns table (id uuid, endpoint text, p256dh text, auth text, language text, hostel_name text, token text, due_in integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_local timestamp := p_now at time zone 'Asia/Kolkata';
  v_today date := v_local::date;
begin
  delete from private.push_subscriptions s
   where exists (select 1 from public.resident_links l
                  where l.id = s.link_id and l.revoked_at is not null)
      or (s.session_id is not null
          and not exists (select 1 from auth.sessions x where x.id = s.session_id));
  delete from private.push_reminder_days d where d.day < v_today - 30;

  if extract(hour from v_local) not between 8 and 20 then
    return;
  end if;
  insert into private.push_reminder_days (day) values (v_today) on conflict do nothing;
  if not found then
    return;
  end if;

  return query
  select t.id, t.endpoint, t.p256dh, t.auth, t.language, t.hostel_name, t.token, due.days
    from (
      -- Each person hears once, about what is most urgent.
      select b.hostel_id, b.resident_id, min(b.due_date - v_today) as days
        from public.invoice_balances b
       where b.status = 'issued' and b.balance - b.pending_cheques > 0
         and b.due_date - v_today in (3, 0, -3)
       group by b.hostel_id, b.resident_id
    ) due
   cross join lateral private.push_residents(due.hostel_id, due.resident_id) t
   where private.claims_waiting(due.resident_id) = 0;
end;
$$;
create function public.push_rent_reminders(p_now timestamptz default now())
returns table (id uuid, endpoint text, p256dh text, auth text, language text, hostel_name text, token text, due_in integer)
language sql security invoker set search_path = ''
as $$ select * from private.push_rent_reminders(p_now); $$;

-- ---------------------------------------------------------------------------
-- Names are also typed as the place of a complaint and the reason it waits.
-- ---------------------------------------------------------------------------
create or replace function private.remove_mentions(p_resident_id uuid, p_complaint_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  picked uuid[];
  mention text;
  gone constant text := '[removed]';
begin
  select array_agg(c.id) into picked
    from public.complaints c join public.residents r on r.hostel_id = c.hostel_id
   where r.id = p_resident_id and c.id = any (p_complaint_ids);
  -- Each part of the name and both numbers, as whole words.
  select '(?<![[:alnum:]])(' ||
         string_agg(regexp_replace(w.word, '([^[:alnum:][:space:]])', '\\\1', 'g'), '|') ||
         ')(?![[:alnum:]])' into mention
    from public.residents r
   cross join lateral (
     select word from regexp_split_to_table(r.full_name, '[[:space:]]+') word
      where char_length(word) >= 3
     union select r.phone where r.phone is not null
     union select r.alt_phone where r.alt_phone is not null
   ) w
   where r.id = p_resident_id;
  if picked is null or mention is null then
    return;
  end if;

  perform set_config('erasure.resident', p_resident_id::text, true);
  perform set_config('erasure.complaints', array_to_string(picked, ','), true);
  update public.complaints c
     set title = left(regexp_replace(c.title, mention, gone, 'gi'), 120),
         description = left(regexp_replace(c.description, mention, gone, 'gi'), 2000),
         area = left(regexp_replace(c.area, mention, gone, 'gi'), 100),
         hold_reason = regexp_replace(c.hold_reason, mention, gone, 'gi'),
         resident_feedback = left(regexp_replace(c.resident_feedback, mention, gone, 'gi'), 500)
   where c.id = any (picked);
  update public.complaint_events e
     set note = left(regexp_replace(e.note, mention, gone, 'gi'), 2000)
   where e.complaint_id = any (picked) and e.note ~* mention;
  perform set_config('erasure.complaints', '', true);
  perform set_config('erasure.resident', '', true);
end;
$$;

revoke execute on function
  private.resident_pin_is_set(uuid), public.resident_pin_is_set(uuid),
  private.confirm_leaving(uuid), public.confirm_leaving(uuid),
  private.push_rent_reminders(timestamptz), public.push_rent_reminders(timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function
  private.resident_pin_is_set(uuid), public.resident_pin_is_set(uuid),
  private.confirm_leaving(uuid), public.confirm_leaving(uuid)
  to authenticated;
grant execute on function
  private.push_rent_reminders(timestamptz), public.push_rent_reminders(timestamptz)
  to service_role;

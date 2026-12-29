-- A resident tells the hostel the day they will leave, from their own page, or
-- staff record it. The office confirms it, which puts the resident on notice.
-- Beds that are about to open can then be promised to someone else.

create table public.leaving_notices (
  id uuid primary key default gen_random_uuid(),
  hostel_id uuid not null references public.hostels (id) on delete cascade,
  resident_id uuid not null,
  -- The day they move out: the bed is free from this day.
  leave_on date not null,
  note text,
  told_by text not null,
  confirmed_at timestamptz,
  confirmed_by_name text,
  -- They stayed, left, or gave a new date.
  ended_at timestamptz,
  created_at timestamptz not null default now(),

  constraint leaving_notices_resident_fkey foreign key (hostel_id, resident_id)
    references public.residents (hostel_id, id) on delete cascade,
  constraint leaving_notices_told_by_valid check (told_by in ('resident', 'hostel')),
  constraint leaving_notices_note_length check (char_length(btrim(note)) between 1 and 500),
  constraint leaving_notices_confirmed_name
    check ((confirmed_at is null) = (confirmed_by_name is null))
);
create unique index leaving_notices_one_open
  on public.leaving_notices (resident_id) where ended_at is null;
create index leaving_notices_hostel_idx
  on public.leaving_notices (hostel_id, leave_on) where ended_at is null;
create index leaving_notices_resident_idx on public.leaving_notices (hostel_id, resident_id);

create trigger leaving_notices_require_account_can_write
  before insert or update on public.leaving_notices
  for each row execute function private.require_account_can_write();

alter table public.leaving_notices enable row level security;
revoke all on public.leaving_notices from anon, authenticated;
grant select on public.leaving_notices to authenticated;
create policy "leaving notices: members read" on public.leaving_notices
  for select to authenticated
  using (hostel_id in (select private.user_hostel_ids()));

-- ---------------------------------------------------------------------------
-- The resident's side
-- ---------------------------------------------------------------------------
create or replace function private.require_leave_day(p_leave_on date)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_leave_on is null or p_leave_on < private.today_ist()
     or p_leave_on > private.today_ist() + 365 then
    raise exception 'Choose a day from today, within a year'
      using errcode = 'P0001', hint = 'leave_day';
  end if;
end;
$$;

create or replace function private.resident_home_leave(p_token text, p_leave_on date, p_note text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me record;
begin
  -- Works even while reporting is off: this is about their own stay.
  select * into me from private.require_resident_link(p_token, false);
  perform private.require_leave_day(p_leave_on);
  if char_length(p_note) > 500 then
    raise exception 'Keep the note short' using errcode = 'P0001', hint = 'leave_note';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('leaving:' || me.resident_id::text, 0));
  if exists (select 1 from public.leaving_notices n
              where n.resident_id = me.resident_id and n.ended_at is null
                and n.confirmed_at is not null) then
    raise exception 'Already confirmed' using errcode = 'P0001', hint = 'leave_confirmed';
  end if;
  if (select count(*) from public.leaving_notices n
       where n.resident_id = me.resident_id and n.told_by = 'resident'
         and n.created_at > now() - interval '1 day') >= 5 then
    raise exception 'Changed too often today' using errcode = 'P0001', hint = 'leave_limit';
  end if;
  update public.leaving_notices set ended_at = now()
   where resident_id = me.resident_id and ended_at is null;
  insert into public.leaving_notices (hostel_id, resident_id, leave_on, note, told_by)
  values (me.hostel_id, me.resident_id, p_leave_on, nullif(btrim(p_note), ''), 'resident');
  return me.hostel_id;
end;
$$;

-- Until the office confirms. After that the bed may be promised to someone.
create or replace function private.resident_home_stay(p_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me record;
begin
  select * into me from private.require_resident_link(p_token, false);
  perform pg_advisory_xact_lock(hashtextextended('leaving:' || me.resident_id::text, 0));
  if exists (select 1 from public.leaving_notices n
              where n.resident_id = me.resident_id and n.ended_at is null
                and n.confirmed_at is not null) then
    raise exception 'Already confirmed' using errcode = 'P0001', hint = 'leave_confirmed';
  end if;
  update public.leaving_notices set ended_at = now()
   where resident_id = me.resident_id and ended_at is null;
end;
$$;

-- ---------------------------------------------------------------------------
-- The office
-- ---------------------------------------------------------------------------

-- Confirms the day the resident gave, or records a day they told staff.
create or replace function private.set_leaving(p_resident_id uuid, p_leave_on date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  resident public.residents;
  open_notice public.leaving_notices;
begin
  -- The same order everywhere: this lock, then the resident's row.
  perform pg_advisory_xact_lock(hashtextextended('leaving:' || p_resident_id::text, 0));
  select * into resident from public.residents r
   where r.id = p_resident_id and r.hostel_id in (select private.user_hostel_ids())
     for update;
  if resident.id is null then
    raise exception 'That resident could not be found'
      using errcode = 'P0001', hint = 'resident_not_found';
  end if;
  if resident.status not in ('active', 'notice')
     or not private.resident_has_live_allocation(resident.id) then
    raise exception 'Only a resident with a bed can give notice'
      using errcode = 'P0001', hint = 'leave_no_bed';
  end if;

  select * into open_notice from public.leaving_notices n
   where n.resident_id = resident.id and n.ended_at is null;
  if open_notice.leave_on = p_leave_on then
    -- Their own day can be confirmed after it has passed.
    update public.leaving_notices
       set confirmed_at = now(), confirmed_by_name = private.actor_name()
     where id = open_notice.id and confirmed_at is null;
  else
    perform private.require_leave_day(p_leave_on);
    update public.leaving_notices set ended_at = now() where id = open_notice.id;
    insert into public.leaving_notices
      (hostel_id, resident_id, leave_on, note, told_by, confirmed_at, confirmed_by_name)
    values (resident.hostel_id, resident.id, p_leave_on, open_notice.note, 'hostel',
            now(), private.actor_name());
  end if;
  update public.residents set status = 'notice' where id = resident.id and status = 'active';
end;
$$;

-- They are staying after all.
create or replace function private.cancel_leaving(p_resident_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('leaving:' || p_resident_id::text, 0));
  if not exists (select 1 from public.residents r
                  where r.id = p_resident_id
                    and r.hostel_id in (select private.user_hostel_ids())) then
    raise exception 'That resident could not be found'
      using errcode = 'P0001', hint = 'resident_not_found';
  end if;
  update public.leaving_notices set ended_at = now()
   where resident_id = p_resident_id and ended_at is null;
  update public.residents set status = 'active' where id = p_resident_id and status = 'notice';
end;
$$;

-- Leaving the bed, or any other status, finishes the notice.
create or replace function private.leaving_notices_finish()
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
  update public.leaving_notices set ended_at = now() where resident_id = who and ended_at is null;
  return null;
end;
$$;
create trigger residents_finish_leaving after update of status on public.residents
  for each row when (new.status <> 'notice' and new.status is distinct from old.status)
  execute function private.leaving_notices_finish();
create trigger allocations_finish_leaving after update of end_date on public.allocations
  for each row when (old.end_date is null and new.end_date is not null
                     and new.vacate_reason <> 'transferred')
  execute function private.leaving_notices_finish();

-- ---------------------------------------------------------------------------
-- The resident's page, erasure and the export know about it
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
    'leaving', (
      select jsonb_build_object('id', n.id, 'leave_on', n.leave_on,
                                'confirmed', n.confirmed_at is not null)
        from public.leaving_notices n
       where n.resident_id = me.resident_id and n.ended_at is null),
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
  delete from public.leaving_notices where resident_id = new.id;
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
    'leaving_notices', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.leaving_notices t where t.hostel_id = p_hostel_id), '[]'),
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

create or replace function public.resident_home_leave(p_token text, p_leave_on date, p_note text)
returns uuid language sql security invoker set search_path = ''
as $$ select private.resident_home_leave(p_token, p_leave_on, p_note); $$;
create or replace function public.resident_home_stay(p_token text)
returns void language sql security invoker set search_path = ''
as $$ select private.resident_home_stay(p_token); $$;
create or replace function public.set_leaving(p_resident_id uuid, p_leave_on date)
returns void language sql security invoker set search_path = ''
as $$ select private.set_leaving(p_resident_id, p_leave_on); $$;
create or replace function public.cancel_leaving(p_resident_id uuid)
returns void language sql security invoker set search_path = ''
as $$ select private.cancel_leaving(p_resident_id); $$;

revoke execute on function
  private.require_leave_day(date), private.leaving_notices_finish(),
  private.resident_home_leave(text, date, text), private.resident_home_stay(text),
  private.set_leaving(uuid, date), private.cancel_leaving(uuid),
  public.resident_home_leave(text, date, text), public.resident_home_stay(text),
  public.set_leaving(uuid, date), public.cancel_leaving(uuid)
  from public, anon, authenticated;
grant execute on function
  private.set_leaving(uuid, date), private.cancel_leaving(uuid),
  public.set_leaving(uuid, date), public.cancel_leaving(uuid)
  to authenticated;
grant execute on function
  private.resident_home_leave(text, date, text), private.resident_home_stay(text),
  public.resident_home_leave(text, date, text), public.resident_home_stay(text)
  to service_role;

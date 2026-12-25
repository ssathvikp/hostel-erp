-- Moving in from spreadsheets, and consent under the DPDP Act 2023.

set check_function_bodies = off;

-- ---------------------------------------------------------------------------
-- Consent
-- ---------------------------------------------------------------------------
-- That a resident was shown the privacy notice and agreed, and to which
-- version of it: recorded by staff at the desk, or by the resident on their
-- own page. Withdrawing keeps the row, so both dates can be shown.
create table public.resident_consents (
  id uuid primary key default gen_random_uuid(),
  hostel_id uuid not null references public.hostels (id) on delete cascade,
  resident_id uuid not null,
  notice_version text not null,
  method text not null,
  given_at timestamptz not null default now(),
  recorded_by_name text,
  withdrawn_at timestamptz,

  constraint resident_consents_resident_fkey foreign key (hostel_id, resident_id)
    references public.residents (hostel_id, id) on delete cascade,
  constraint resident_consents_version_length check (char_length(notice_version) between 1 and 20),
  constraint resident_consents_method_valid check (method in ('in_person', 'resident_page'))
);

create unique index resident_consents_one_live
  on public.resident_consents (resident_id, notice_version) where withdrawn_at is null;
create index resident_consents_hostel_idx on public.resident_consents (hostel_id);
create trigger resident_consents_require_account_can_write
  before insert or update or delete on public.resident_consents
  for each row execute function private.require_account_can_write();

alter table public.resident_consents enable row level security;
revoke all on public.resident_consents from anon, authenticated;
grant select on public.resident_consents to authenticated;
create policy "resident consents: members read"
  on public.resident_consents for select to authenticated
  using (hostel_id in (select private.user_hostel_ids()));

create or replace function private.record_consent(p_resident_id uuid, p_version text, p_given boolean)
returns void
language plpgsql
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
  if p_given then
    insert into public.resident_consents (hostel_id, resident_id, notice_version, method, recorded_by_name)
    values (hostel, p_resident_id, p_version, 'in_person', private.actor_name())
    on conflict (resident_id, notice_version) where withdrawn_at is null do nothing;
  else
    update public.resident_consents set withdrawn_at = now()
     where resident_id = p_resident_id and withdrawn_at is null;
  end if;
end;
$$;

create or replace function public.record_consent(p_resident_id uuid, p_version text, p_given boolean)
returns void
language sql
set search_path = ''
as $$ select private.record_consent(p_resident_id, p_version, p_given); $$;

create or replace function private.resident_home_consent(p_token text, p_version text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me record;
begin
  select * into me from private.require_resident_link(p_token, false);
  insert into public.resident_consents (hostel_id, resident_id, notice_version, method)
  values (me.hostel_id, me.resident_id, p_version, 'resident_page')
  on conflict (resident_id, notice_version) where withdrawn_at is null do nothing;
end;
$$;

create or replace function public.resident_home_consent(p_token text, p_version text)
returns void
language sql
set search_path = ''
as $$ select private.resident_home_consent(p_token, p_version); $$;

-- The resident's page also shows the weekly menu, the meals they are
-- skipping, and whether they have agreed to the privacy notice.
create or replace function private.resident_home(p_token text)
returns jsonb
language plpgsql
stable
security definer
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

-- The export covers every table added since the last version of it.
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
-- Import
-- ---------------------------------------------------------------------------
create or replace function private.allocations_first_stay_charges()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  sharing text;
begin
  -- An imported stay began before this app: its admission fee and deposit
  -- were settled then.
  if private.is_importing() then
    return null;
  end if;
  if exists (
    select 1 from public.allocations a where a.resident_id = new.resident_id and a.id <> new.id
  ) then
    return null;
  end if;
  select rm.sharing_type into sharing from public.rooms rm where rm.id = new.room_id;

  insert into public.resident_charges
    (hostel_id, resident_id, fee_head_id, description, amount, charge_date, created_by)
  select new.hostel_id, new.resident_id, h.id, h.name,
         private.fee_head_rate(h.id, sharing, new.start_date), new.start_date, new.created_by
    from public.fee_heads h
   where h.hostel_id = new.hostel_id
     and h.billing = 'one_time'
     and h.charge_on_first_stay
     and h.active
     and private.fee_head_rate(h.id, sharing, new.start_date) is not null;
  return null;
end;
$$;

create or replace function private.allocations_request_deposit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  amount integer;
begin
  -- An imported stay began before this app: its admission fee and deposit
  -- were settled then.
  if private.is_importing() then
    return null;
  end if;
  if exists (select 1 from public.deposit_ledger d where d.resident_id = new.resident_id) then
    return null;
  end if;
  select da.amount into amount
    from public.deposit_amounts da
    join public.rooms rm on rm.id = new.room_id
   where da.hostel_id = new.hostel_id and da.sharing_type = rm.sharing_type;
  if amount is not null then
    insert into public.deposit_ledger (hostel_id, resident_id, kind, amount, paid_at, recorded_by)
    values (new.hostel_id, new.resident_id, 'due', amount, new.start_date, new.created_by);
  end if;
  return null;
end;
$$;

-- One call, all or nothing: a bad row stops the import and is named by its
-- line in the file. The app has already checked every field.
create or replace function private.import_failed(p_line integer, p_message text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Line %: %', p_line, p_message
    using errcode = 'P0001', hint = 'import_row', detail = p_line::text;
end;
$$;

create or replace function private.import_rooms(p_hostel_id uuid, p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  item jsonb;
  total integer := 0;
begin
  perform private.require_owned_hostel(p_hostel_id);
  if jsonb_array_length(p_rows) not between 1 and 500 then
    raise exception 'Import 1 to 500 rows at a time' using errcode = 'P0001', hint = 'import_size';
  end if;
  for item in select e from jsonb_array_elements(p_rows) e loop
    begin
      insert into public.rooms (hostel_id, room_number, floor, sharing_type, capacity)
      values (p_hostel_id, item ->> 'room_number', (item ->> 'floor')::integer,
              item ->> 'sharing_type', (item ->> 'capacity')::integer);
    exception
      when unique_violation then
        perform private.import_failed((item ->> 'line')::integer,
          'room ' || (item ->> 'room_number') || ' already exists');
      when check_violation then
        perform private.import_failed((item ->> 'line')::integer,
          'the floor, sharing type and number of beds do not fit together');
    end;
    total := total + 1;
  end loop;
  return total;
end;
$$;

create or replace function private.import_residents(p_hostel_id uuid, p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  item jsonb;
  line integer;
  person uuid;
  bed record;
  people integer := 0;
  stays integer := 0;
begin
  perform private.require_owned_hostel(p_hostel_id);
  if jsonb_array_length(p_rows) not between 1 and 500 then
    raise exception 'Import 1 to 500 rows at a time' using errcode = 'P0001', hint = 'import_size';
  end if;
  perform set_config('hostel_erp.importing', '1', true);
  for item in select e from jsonb_array_elements(p_rows) e loop
    line := (item ->> 'line')::integer;
    begin
      insert into public.residents
        (hostel_id, full_name, phone, alt_phone, email, gender, dob, id_proof_type, id_proof_last4,
         id_proof_hash, guardian_name, guardian_phone, permanent_address, joining_date, notes)
      values (p_hostel_id, item ->> 'full_name', item ->> 'phone', item ->> 'alt_phone',
              item ->> 'email', item ->> 'gender', (item ->> 'dob')::date, item ->> 'id_proof_type',
              item ->> 'id_proof_last4', item ->> 'id_proof_hash', item ->> 'guardian_name',
              item ->> 'guardian_phone', item ->> 'permanent_address',
              (item ->> 'joining_date')::date, item ->> 'notes')
      returning id into person;
    exception
      when unique_violation then
        perform private.import_failed(line, 'a resident with this phone number or ID proof already exists');
      when check_violation then
        perform private.import_failed(line, 'some of these details are not valid');
    end;
    people := people + 1;

    if item ->> 'room_number' is not null then
      select b.id, b.room_id into bed
        from public.beds b join public.rooms r on r.id = b.room_id
       where b.hostel_id = p_hostel_id and b.archived_at is null
         and lower(r.room_number) = lower(item ->> 'room_number')
         and (item ->> 'bed' is null or lower(b.bed_label) = lower(item ->> 'bed'))
         and not exists (select 1 from public.allocations a
                          where a.bed_id = b.id and (a.end_date is null or a.end_date >= private.today_ist()))
       order by b.bed_label limit 1;
      if bed.id is null then
        perform private.import_failed(line, 'room ' || (item ->> 'room_number')
          || coalesce(', bed ' || (item ->> 'bed'), '') || ' does not exist or has no free bed');
      end if;
      begin
        insert into public.allocations (hostel_id, resident_id, bed_id, room_id, start_date, rent_override, created_by)
        values (p_hostel_id, person, bed.id, bed.room_id, (item ->> 'joining_date')::date,
                (item ->> 'rent')::integer, auth.uid());
      exception
        when exclusion_violation or unique_violation then
          perform private.import_failed(line, 'that bed was taken on the joining date');
        when check_violation or raise_exception then
          perform private.import_failed(line, 'the stay could not be recorded: ' || sqlerrm);
      end;
      stays := stays + 1;
    end if;
  end loop;
  perform set_config('hostel_erp.importing', '', true);
  return jsonb_build_object('residents', people, 'stays', stays);
end;
$$;

create or replace function public.import_rooms(p_hostel_id uuid, p_rows jsonb)
returns integer
language sql
set search_path = ''
as $$ select private.import_rooms(p_hostel_id, p_rows); $$;

create or replace function public.import_residents(p_hostel_id uuid, p_rows jsonb)
returns jsonb
language sql
set search_path = ''
as $$ select private.import_residents(p_hostel_id, p_rows); $$;

revoke execute on function private.record_consent(uuid, text, boolean),
  private.resident_home_consent(text, text), private.import_failed(integer, text),
  private.import_rooms(uuid, jsonb), private.import_residents(uuid, jsonb) from public;
revoke execute on function public.record_consent(uuid, text, boolean),
  public.import_rooms(uuid, jsonb), public.import_residents(uuid, jsonb) from public, anon;
revoke execute on function public.resident_home_consent(text, text) from public, anon, authenticated;
grant execute on function private.record_consent(uuid, text, boolean),
  private.import_rooms(uuid, jsonb), private.import_residents(uuid, jsonb) to authenticated;
grant execute on function private.resident_home_consent(text, text),
  public.resident_home_consent(text, text) to service_role;

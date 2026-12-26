-- Staff attendance: who came to work, day by day. It uses the staff records,
-- so a cook or a cleaner needs no sign-in. Those records hold pay and phone
-- numbers and stay with the owner; staff see only names, jobs and marks.

create table public.staff_attendance (
  hostel_id uuid not null references public.hostels (id) on delete cascade,
  staff_record_id uuid not null,
  day date not null,
  status text not null,
  note text,
  marked_by_name text not null,
  marked_at timestamptz not null default now(),

  primary key (staff_record_id, day),
  constraint staff_attendance_record_fkey foreign key (hostel_id, staff_record_id)
    references public.staff_records (hostel_id, id) on delete cascade,
  constraint staff_attendance_status_valid
    check (status in ('present', 'half_day', 'absent', 'leave', 'week_off')),
  constraint staff_attendance_note_length check (char_length(btrim(note)) between 1 and 200)
);
create index staff_attendance_hostel_day_idx on public.staff_attendance (hostel_id, day);
create index staff_attendance_record_idx on public.staff_attendance (hostel_id, staff_record_id);

create trigger staff_attendance_require_account_can_write
  before insert or update on public.staff_attendance
  for each row execute function private.require_account_can_write();

alter table public.staff_attendance enable row level security;
revoke all on public.staff_attendance from anon, authenticated;
grant select on public.staff_attendance to authenticated;
create policy "staff attendance: owners read" on public.staff_attendance
  for select to authenticated using (hostel_id in (select private.user_owned_hostel_ids()));

-- Everyone employed that day, with their mark if there is one.
create or replace function private.staff_attendance_sheet(p_hostel_id uuid, p_day date)
returns table (
  staff_record_id uuid, full_name text, job text, status text, note text,
  marked_by_name text, marked_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_hostel_member(p_hostel_id);
  return query
    select s.id, s.full_name, s.job, a.status, a.note, a.marked_by_name, a.marked_at
      from public.staff_records s
      left join public.staff_attendance a on a.staff_record_id = s.id and a.day = p_day
     where s.hostel_id = p_hostel_id
       and s.joined_on <= p_day and (s.left_on is null or s.left_on >= p_day)
     order by s.full_name, s.id;
end;
$$;

-- p_marks: { "<staff record id>": { "status": "present", "note": null } }.
-- Only the people in it are changed. Returns how many it named.
create or replace function private.mark_staff_attendance(
  p_hostel_id uuid, p_day date, p_marks jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := private.today_ist();
  named integer;
begin
  perform private.require_hostel_member(p_hostel_id);
  if p_day is null or p_day > today then
    raise exception 'A future day cannot be marked'
      using errcode = 'P0001', hint = 'attendance_future';
  end if;
  -- An older day changes what someone may be paid: that is the owner's.
  if p_day < today - 1 and p_hostel_id not in (select private.user_owned_hostel_ids()) then
    raise exception 'Staff can mark today and yesterday'
      using errcode = 'P0001', hint = 'attendance_too_old';
  end if;
  if p_marks is null or jsonb_typeof(p_marks) <> 'object' or p_marks = '{}'::jsonb then
    raise exception 'Nobody was marked' using errcode = 'P0001', hint = 'attendance_empty';
  end if;
  if exists (
    select 1 from jsonb_each(p_marks) m
     where coalesce(m.value ->> 'status', '')
             not in ('present', 'half_day', 'absent', 'leave', 'week_off')
        or char_length(m.value ->> 'note') > 200
  ) then
    raise exception 'That is not a mark' using errcode = 'P0001', hint = 'attendance_mark';
  end if;
  -- Someone not employed here that day is refused, not passed over.
  if exists (
    select 1 from jsonb_object_keys(p_marks) k
     where not exists (
       select 1 from public.staff_records s
        where s.hostel_id = p_hostel_id and s.id::text = k
          and s.joined_on <= p_day and (s.left_on is null or s.left_on >= p_day))
  ) then
    raise exception 'Not employed here that day' using errcode = 'P0001', hint = 'attendance_person';
  end if;

  -- One order for everyone, so two people saving at once cannot deadlock.
  insert into public.staff_attendance as a
    (hostel_id, staff_record_id, day, status, note, marked_by_name)
  select p_hostel_id, m.key::uuid, p_day, m.value ->> 'status',
         nullif(btrim(m.value ->> 'note'), ''), private.actor_name()
    from jsonb_each(p_marks) m
   order by m.key
  on conflict (staff_record_id, day) do update
    set status = excluded.status, note = excluded.note,
        marked_by_name = excluded.marked_by_name, marked_at = now()
    -- Saving the sheet again does not put a new name on old marks.
    where (a.status, a.note) is distinct from (excluded.status, excluded.note);
  select count(*) into named from jsonb_object_keys(p_marks);
  return named;
end;
$$;

-- Everyone who worked here in the month, with their marks: owner only. Marks
-- outside the dates someone was employed are kept but not returned.
create or replace function private.staff_attendance_month(p_hostel_id uuid, p_month date)
returns table (
  staff_record_id uuid, full_name text, job text, joined_on date, left_on date, marks jsonb)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  first_day date := date_trunc('month', p_month)::date;
  last_day date := (date_trunc('month', p_month) + interval '1 month - 1 day')::date;
begin
  perform private.require_owned_hostel(p_hostel_id);
  return query
    select s.id, s.full_name, s.job, s.joined_on, s.left_on,
           coalesce((
             select jsonb_object_agg(a.day, jsonb_build_object('status', a.status, 'note', a.note))
               from public.staff_attendance a
              where a.staff_record_id = s.id and a.day between first_day and last_day
                and a.day >= s.joined_on and (s.left_on is null or a.day <= s.left_on)
           ), '{}'::jsonb)
      from public.staff_records s
     where s.hostel_id = p_hostel_id
       and s.joined_on <= last_day and (s.left_on is null or s.left_on >= first_day)
     order by s.full_name, s.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Export, and who may call what
-- ---------------------------------------------------------------------------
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


create or replace function public.staff_attendance_sheet(p_hostel_id uuid, p_day date)
returns table (
  staff_record_id uuid, full_name text, job text, status text, note text,
  marked_by_name text, marked_at timestamptz)
language sql stable security invoker set search_path = ''
as $$ select * from private.staff_attendance_sheet(p_hostel_id, p_day); $$;
create or replace function public.mark_staff_attendance(p_hostel_id uuid, p_day date, p_marks jsonb)
returns integer language sql security invoker set search_path = ''
as $$ select private.mark_staff_attendance(p_hostel_id, p_day, p_marks); $$;
create or replace function public.staff_attendance_month(p_hostel_id uuid, p_month date)
returns table (
  staff_record_id uuid, full_name text, job text, joined_on date, left_on date, marks jsonb)
language sql stable security invoker set search_path = ''
as $$ select * from private.staff_attendance_month(p_hostel_id, p_month); $$;

revoke execute on function
  private.staff_attendance_sheet(uuid, date), private.mark_staff_attendance(uuid, date, jsonb),
  private.staff_attendance_month(uuid, date), public.staff_attendance_sheet(uuid, date),
  public.mark_staff_attendance(uuid, date, jsonb), public.staff_attendance_month(uuid, date)
  from public, anon, authenticated;
grant execute on function
  private.staff_attendance_sheet(uuid, date), private.mark_staff_attendance(uuid, date, jsonb),
  private.staff_attendance_month(uuid, date), public.staff_attendance_sheet(uuid, date),
  public.mark_staff_attendance(uuid, date, jsonb), public.staff_attendance_month(uuid, date)
  to authenticated;

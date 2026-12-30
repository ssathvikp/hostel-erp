-- People asking about a bed: whom to call back, until they move in or say no.

create table public.enquiries (
  id uuid primary key default gen_random_uuid(),
  hostel_id uuid not null references public.hostels (id) on delete cascade,
  full_name text not null,
  phone text not null,
  -- What they are looking for, as far as they said.
  sharing_type text,
  move_in_on date,
  note text,
  -- The day to call them next.
  follow_up_on date not null,
  outcome text,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  recorded_by uuid default auth.uid() references public.profiles (id) on delete set null,
  recorded_by_name text,

  constraint enquiries_name_length check (char_length(btrim(full_name)) between 1 and 120),
  constraint enquiries_phone_format check (phone ~ '^[6-9][0-9]{9}$'),
  constraint enquiries_sharing_type_valid
    check (sharing_type in ('single', 'double', 'triple', 'four_plus')),
  constraint enquiries_note_length check (char_length(btrim(note)) between 1 and 500),
  constraint enquiries_outcome_valid check (outcome in ('joined', 'lost')),
  constraint enquiries_closed_with_outcome check ((outcome is null) = (closed_at is null))
);

-- One open enquiry per number, so two people at the desk do not both call.
create unique index enquiries_one_open on public.enquiries (hostel_id, phone) where outcome is null;
create index enquiries_follow_up_idx on public.enquiries (hostel_id, follow_up_on) where outcome is null;
create index enquiries_closed_idx on public.enquiries (hostel_id, closed_at desc) where outcome is not null;
create index enquiries_recorded_by_idx on public.enquiries (recorded_by);

create or replace function private.enquiries_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.recorded_by_name := (select p.full_name from public.profiles p where p.id = new.recorded_by);
  end if;
  if new.outcome is null then
    new.closed_at := null;
  elsif tg_op = 'INSERT' or old.outcome is distinct from new.outcome then
    new.closed_at := now();
  end if;
  return new;
end;
$$;

create trigger enquiries_guard
  before insert or update on public.enquiries
  for each row execute function private.enquiries_guard();
create trigger enquiries_set_updated_at
  before update on public.enquiries
  for each row execute function private.set_updated_at();
create trigger enquiries_require_account_can_write
  before insert or update on public.enquiries
  for each row execute function private.require_account_can_write();

alter table public.enquiries enable row level security;
revoke all on public.enquiries from anon, authenticated;
grant select on public.enquiries to authenticated;
grant insert (hostel_id, full_name, phone, sharing_type, move_in_on, note, follow_up_on)
  on public.enquiries to authenticated;
grant update (follow_up_on, outcome) on public.enquiries to authenticated;
create policy "enquiries: members read"
  on public.enquiries for select to authenticated
  using (hostel_id in (select private.user_hostel_ids()));
create policy "enquiries: members add"
  on public.enquiries for insert to authenticated
  with check (hostel_id in (select private.user_hostel_ids()));
create policy "enquiries: members update"
  on public.enquiries for update to authenticated
  using (hostel_id in (select private.user_hostel_ids()))
  with check (hostel_id in (select private.user_hostel_ids()));

-- Registering someone with the same number settles their enquiry; erasing
-- them takes it away.
create or replace function private.residents_settle_enquiry()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.enquiries set outcome = 'joined'
     where hostel_id = new.hostel_id and phone = new.phone and outcome is null;
  else
    delete from public.enquiries
     where hostel_id = old.hostel_id and phone in (old.phone, old.alt_phone);
  end if;
  return null;
end;
$$;

create trigger residents_settle_enquiry
  after insert on public.residents
  for each row execute function private.residents_settle_enquiry();
create trigger residents_erase_enquiry
  after update of erased_at on public.residents
  for each row when (old.erased_at is null and new.erased_at is not null)
  execute function private.residents_settle_enquiry();

-- They never became residents, so their numbers are not kept for long.
create or replace function private.purge_enquiries()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.enquiries
   where closed_at < now() - interval '90 days'
      or (outcome is null and greatest(updated_at, follow_up_on::timestamptz) < now() - interval '180 days');
$$;
select cron.schedule('purge-enquiries', '53 3 * * *', $$select private.purge_enquiries()$$);

revoke execute on function
  private.enquiries_guard(), private.residents_settle_enquiry(), private.purge_enquiries()
  from public, anon, authenticated;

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
    'enquiries', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.enquiries t where t.hostel_id = p_hostel_id), '[]'),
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

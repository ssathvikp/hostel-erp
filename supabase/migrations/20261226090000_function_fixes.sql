-- Faults found reading every database function (2026-12-26).

-- ---------------------------------------------------------------------------
-- 1. Voiding a payment made from credit or a deposit gives the money back
-- ---------------------------------------------------------------------------

-- The payment was voided but the credit or deposit stayed used, so the
-- resident's money was lost. The voided payment itself keeps the history:
-- its mode, amount and the owner's reason.
create or replace function private.payments_return_balance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.mode = 'credit' then
    delete from public.resident_credit where payment_id = new.id and kind = 'applied';
  else
    delete from public.deposit_ledger where payment_id = new.id and kind = 'applied';
  end if;
  return null;
end;
$$;

revoke execute on function private.payments_return_balance() from public;

create trigger payments_return_balance
  after update of voided_at, void_reason on public.payments
  for each row
  when (old.voided_at is null and new.voided_at is not null and new.mode in ('credit', 'deposit'))
  execute function private.payments_return_balance();

-- Payments already voided this way.
delete from public.resident_credit c
 using public.payments p
 where p.id = c.payment_id and c.kind = 'applied' and p.voided_at is not null;
delete from public.deposit_ledger d
 using public.payments p
 where p.id = d.payment_id and d.kind = 'applied' and p.voided_at is not null;

-- ---------------------------------------------------------------------------
-- 2. Voiding an invoice drops the late fee still waiting to be billed for it
-- ---------------------------------------------------------------------------

create or replace function private.invoices_release_charges()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'void' and old.status <> 'void' then
    update public.resident_charges
       set status = 'pending', invoice_id = null
     where invoice_id = new.id and status = 'invoiced';
    -- A fee for paying this invoice late has nothing left to stand on. One
    -- already billed is on another invoice, which the owner voids itself.
    update public.resident_charges
       set status = 'void', void_reason = 'The invoice it was for was voided'
     where for_invoice_id = new.id and status = 'pending';
  end if;
  return null;
end;
$$;

update public.resident_charges c
   set status = 'void', void_reason = 'The invoice it was for was voided'
  from public.invoices i
 where i.id = c.for_invoice_id and i.status = 'void' and c.status = 'pending';

-- ---------------------------------------------------------------------------
-- 3. Scheduled maintenance in a hidden category is still created
-- ---------------------------------------------------------------------------

-- It used to raise an error, which stopped the daily job for every hostel.
create or replace function private.raise_complaint(p_hostel_id uuid, p_category_id uuid, p_title text, p_description text, p_priority text, p_room_id uuid, p_bed_id uuid, p_area text, p_resident_id uuid, p_bed_maintenance boolean, p_kind text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  next_number integer;
  complaint uuid;
begin
  if not exists (
    select 1 from public.complaint_categories cat
     where cat.id = p_category_id and cat.hostel_id = p_hostel_id
       and (cat.active or p_kind = 'scheduled')
  ) then
    raise exception 'Choose a category' using errcode = 'P0001', hint = 'complaint_category';
  end if;
  if p_bed_id is not null and not exists (
    select 1 from public.beds b where b.id = p_bed_id and b.room_id = p_room_id
  ) then
    raise exception 'That bed is not in the room' using errcode = 'P0001', hint = 'complaint_bed';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('complaint_number:' || p_hostel_id::text, 0));
  select coalesce(max(c.number), 0) + 1 into next_number
    from public.complaints c where c.hostel_id = p_hostel_id;

  insert into public.complaints
    (hostel_id, number, kind, room_id, bed_id, area, resident_id, category_id, priority,
     title, description, raised_by, raised_by_name)
  values
    (p_hostel_id, next_number, p_kind, p_room_id, p_bed_id, nullif(btrim(p_area), ''), p_resident_id,
     p_category_id, coalesce(p_priority, 'normal'), btrim(p_title), nullif(btrim(p_description), ''),
     auth.uid(), private.actor_name())
  returning id into complaint;
  perform private.log_complaint(complaint, 'created', null, null, 'open');

  if p_bed_maintenance and p_bed_id is not null then
    update public.beds
       set status = 'maintenance', status_reason = 'Complaint #' || next_number
     where id = p_bed_id;
  end if;

  perform private.route_complaint(complaint);
  return complaint;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. A finished job stays as the worker first reported it
-- ---------------------------------------------------------------------------

create or replace function private.job_act(p_token text, p_action text, p_note text DEFAULT NULL::text, p_charge integer DEFAULT NULL::integer)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  link public.complaint_job_links;
  c record;
  actor text;
begin
  link := private.job_link(p_token);
  if link.id is null then
    raise exception 'This job link no longer works' using errcode = 'P0001', hint = 'job_link_dead';
  end if;
  select cm.id, cm.status, cm.vendor_charge into c
    from public.complaints cm where cm.id = link.complaint_id for update;
  if c.status in ('resolved', 'closed') then
    raise exception 'This job is finished' using errcode = 'P0001', hint = 'complaint_finished';
  end if;
  actor := (select w.name from public.workers w where w.id = link.worker_id) || ' (job link)';

  if p_action = 'accept' then
    update public.complaint_job_links set accepted_at = coalesce(accepted_at, now()) where id = link.id;
    update public.complaints set responded_at = coalesce(responded_at, now()) where id = c.id;
    perform private.log_complaint(c.id, 'accepted', p_note, p_worker_id => link.worker_id,
                                  p_actor_name => actor);
  elsif p_action = 'decline' then
    if nullif(btrim(p_note), '') is null then
      raise exception 'Give a reason' using errcode = 'P0001', hint = 'reason_required';
    end if;
    perform private.log_complaint(c.id, 'declined', p_note, p_worker_id => link.worker_id,
                                  p_actor_name => actor);
    perform private.assign_complaint(c.id, null, actor);
    perform private.route_complaint(c.id);
  elsif p_action = 'on_the_way' then
    perform private.log_complaint(c.id, 'comment', coalesce(nullif(btrim(p_note), ''), 'On the way'),
                                  p_worker_id => link.worker_id, p_actor_name => actor);
  elsif p_action = 'start' then
    update public.complaint_job_links set accepted_at = coalesce(accepted_at, now()) where id = link.id;
    if c.status <> 'in_progress' then
      perform private.set_complaint_status(c.id, 'in_progress', p_note, actor);
    end if;
  elsif p_action = 'done' then
    if p_charge is not null then
      if p_charge < 0 or p_charge > 10000000 then
        raise exception 'Enter your charge in rupees' using errcode = 'P0001', hint = 'payment_amount';
      end if;
      update public.complaints set vendor_charge = p_charge where id = c.id;
      perform private.log_complaint(c.id, 'cost', 'Charge entered: ₹' || to_char(p_charge / 100.0, 'FM99999990.00'),
                                    p_worker_id => link.worker_id, p_actor_name => actor);
    end if;
    perform private.set_complaint_status(c.id, 'resolved', p_note, actor);
  else
    raise exception 'Unknown action' using errcode = 'P0001', hint = 'job_action';
  end if;
  return p_action;
end;
$$;

create or replace function private.set_complaint_status(p_complaint_id uuid, p_status text, p_note text, p_actor text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_status text;
  bed uuid;
begin
  select c.status, c.bed_id into current_status, bed
    from public.complaints c where c.id = p_complaint_id for update;
  -- A second press of the same button changes nothing and tells nobody.
  if p_status = current_status and p_status <> 'on_hold' then
    return;
  end if;
  if p_status in ('on_hold', 'reopened') and nullif(btrim(p_note), '') is null then
    raise exception 'Give a reason' using errcode = 'P0001', hint = 'reason_required';
  end if;
  if p_status = 'assigned' then
    raise exception 'Assign a worker instead' using errcode = 'P0001', hint = 'complaint_transition';
  end if;

  update public.complaints
     set status = p_status,
         hold_reason = case when p_status = 'on_hold' then btrim(p_note) end
   where id = p_complaint_id;
  perform private.log_complaint(p_complaint_id, 'status', p_note, current_status, p_status,
                                null, p_actor);

  -- A fixed bed taken out of service for this complaint goes back into use.
  if p_status in ('resolved', 'closed') and bed is not null then
    update public.beds b
       set status = 'available'
     where b.id = bed and b.status = 'maintenance'
       and b.status_reason = 'Complaint #' || (select c.number from public.complaints c where c.id = p_complaint_id);
  end if;

  if p_status = 'reopened' then
    perform private.route_complaint(p_complaint_id);
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. An imported stay cannot start in the future
-- ---------------------------------------------------------------------------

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
      if (item ->> 'joining_date')::date > private.today_ist() then
        perform private.import_failed(line, 'a stay cannot start in the future');
      end if;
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

-- ---------------------------------------------------------------------------
-- 6. Emails that name an erased resident go too, and old emails are cleared
-- ---------------------------------------------------------------------------

create or replace function private.residents_erase_messages()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.sms_outbox
   where hostel_id = old.hostel_id and (resident_id = old.id or to_phone = old.phone);
  delete from public.resident_codes where hostel_id = old.hostel_id and phone = old.phone;
  delete from public.email_outbox m
   using public.allocation_events e
   where e.resident_id = old.id and m.dedupe_key = 'stay_notice:' || e.id;
  return null;
end;
$$;

delete from public.email_outbox m
 using public.allocation_events e, public.residents r
 where r.id = e.resident_id and r.erased_at is not null and m.dedupe_key = 'stay_notice:' || e.id;

select cron.schedule(
  'purge-email-log', '51 3 * * *',
  $$delete from public.email_outbox where created_at < now() - interval '180 days'$$
);

-- ---------------------------------------------------------------------------
-- 7. The export holds every table of the hostel, as its page says
-- ---------------------------------------------------------------------------

-- Left out on purpose: keys, links and codes that open something.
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

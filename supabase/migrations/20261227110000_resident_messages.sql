-- One message to many residents, sent by hand from the hostel's own WhatsApp.
--
-- The app keeps the text and who it is for, and how far the sender has got.
-- Phone numbers, dues and links are read when the list is shown, so they are
-- current and nothing is left behind when a resident is erased.

create table public.resident_messages (
  id uuid primary key default gen_random_uuid(),
  hostel_id uuid not null references public.hostels (id) on delete cascade,
  title text not null,
  body text not null,
  audience text not null,
  -- The floor's number or the room's id.
  audience_value text,
  created_by_name text,
  created_at timestamptz not null default now(),

  constraint resident_messages_hostel_id_id_key unique (hostel_id, id),
  constraint resident_messages_title_length check (char_length(btrim(title)) between 1 and 80),
  constraint resident_messages_body_length check (char_length(btrim(body)) between 1 and 1000),
  constraint resident_messages_audience_valid
    check (audience in ('everyone', 'floor', 'room', 'owing', 'overdue')),
  constraint resident_messages_audience_value
    check ((audience in ('floor', 'room')) = (audience_value is not null))
);
create index resident_messages_hostel_idx on public.resident_messages (hostel_id, created_at desc);

create table public.resident_message_recipients (
  hostel_id uuid not null references public.hostels (id) on delete cascade,
  message_id uuid not null,
  resident_id uuid not null,
  opened_at timestamptz,
  opened_by_name text,
  skipped_at timestamptz,

  primary key (message_id, resident_id),
  constraint resident_message_recipients_message_fkey foreign key (hostel_id, message_id)
    references public.resident_messages (hostel_id, id) on delete cascade,
  constraint resident_message_recipients_resident_fkey foreign key (hostel_id, resident_id)
    references public.residents (hostel_id, id) on delete cascade,
  constraint resident_message_recipients_one_state
    check (opened_at is null or skipped_at is null)
);
create index resident_message_recipients_resident_idx
  on public.resident_message_recipients (hostel_id, resident_id);
create index resident_message_recipients_message_idx
  on public.resident_message_recipients (hostel_id, message_id);

create trigger resident_messages_require_account_can_write
  before insert or update on public.resident_messages
  for each row execute function private.require_account_can_write();
create trigger resident_message_recipients_require_account_can_write
  before insert or update on public.resident_message_recipients
  for each row execute function private.require_account_can_write();

alter table public.resident_messages enable row level security;
alter table public.resident_message_recipients enable row level security;
revoke all on public.resident_messages, public.resident_message_recipients
  from anon, authenticated;
grant select on public.resident_messages, public.resident_message_recipients to authenticated;
create policy "resident messages: members read" on public.resident_messages
  for select to authenticated using (hostel_id in (select private.user_hostel_ids()));
create policy "resident message recipients: members read" on public.resident_message_recipients
  for select to authenticated using (hostel_id in (select private.user_hostel_ids()));

-- ---------------------------------------------------------------------------
-- Who gets it
-- ---------------------------------------------------------------------------
-- Everyone with a bed today. What they owe leaves out pending cheques and
-- UPI payments waiting to be confirmed: nobody is chased for money they say
-- they have sent.
create or replace function private.message_audience(
  p_hostel_id uuid, p_audience text, p_value text)
returns table (
  resident_id uuid, full_name text, room_id uuid, room_number text, floor integer,
  has_phone boolean, owed bigint, overdue boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.resident_id, p.full_name, p.room_id, p.room_number, p.floor, p.has_phone, p.owed,
         p.overdue
    from (
      select r.id as resident_id, r.full_name::text as full_name, rm.id as room_id,
             rm.room_number::text as room_number, rm.floor::integer as floor,
             r.phone is not null as has_phone,
             greatest(private.resident_owed(r.id) - private.claims_waiting(r.id), 0) as owed,
             coalesce((
               select sum(b.balance - b.pending_cheques) from public.invoice_balances b
                where b.resident_id = r.id and b.status = 'issued' and b.due_status = 'overdue'
             ), 0) > private.claims_waiting(r.id) as overdue
        from public.residents r
        join public.allocations a on a.resident_id = r.id
         and a.start_date <= private.today_ist()
         and (a.end_date is null or a.end_date >= private.today_ist())
        join public.rooms rm on rm.id = a.room_id
       where r.hostel_id = p_hostel_id and r.status in ('active', 'notice')
         and r.erased_at is null
    ) p
   where case p_audience
           when 'everyone' then true
           when 'floor' then p.floor::text = p_value
           when 'room' then p.room_id::text = p_value
           when 'owing' then p.owed > 0
           when 'overdue' then p.overdue
           else false
         end
   order by p.floor, lpad(p.room_number, 20, '0'), p.full_name, p.resident_id;
$$;

create or replace function private.resident_message_audience(
  p_hostel_id uuid, p_audience text, p_value text)
returns table (
  resident_id uuid, full_name text, room_id uuid, room_number text, floor integer,
  has_phone boolean, owed bigint, overdue boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_hostel_member(p_hostel_id);
  return query select * from private.message_audience(p_hostel_id, p_audience, p_value);
end;
$$;

create or replace function private.create_resident_message(
  p_hostel_id uuid, p_title text, p_body text, p_audience text, p_value text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  message uuid;
  people uuid[];
begin
  perform private.require_hostel_member(p_hostel_id);
  select array_agg(a.resident_id) into people
    from private.message_audience(p_hostel_id, p_audience, p_value) a;
  if people is null then
    raise exception 'Nobody to send this to' using errcode = 'P0001', hint = 'message_nobody';
  end if;

  insert into public.resident_messages
    (hostel_id, title, body, audience, audience_value, created_by_name)
  values (p_hostel_id, btrim(p_title), btrim(p_body), p_audience,
          case when p_audience in ('floor', 'room') then p_value end, private.actor_name())
  returning id into message;
  insert into public.resident_message_recipients (hostel_id, message_id, resident_id)
  select p_hostel_id, message, person from unnest(people) as person;

  -- Makes the links that are missing. A link that works is never replaced.
  if strpos(p_body, '{link}') > 0 then
    perform private.make_resident_link(person, false) from unnest(people) as person;
  end if;
  return message;
end;
$$;

-- ---------------------------------------------------------------------------
-- Sending it, one person at a time
-- ---------------------------------------------------------------------------
create or replace function private.resident_message_sheet(p_message_id uuid)
returns table (
  resident_id uuid, full_name text, room_number text, phone text, owed bigint,
  link_token text, here boolean, opened_at timestamptz, opened_by_name text,
  skipped_at timestamptz)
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
           l.token, a.resident_id is not null, p.opened_at, p.opened_by_name, p.skipped_at
      from public.resident_message_recipients p
      join public.residents r on r.id = p.resident_id
      left join private.message_audience(hostel, 'everyone', null) a on a.resident_id = r.id
      left join public.resident_links l on l.resident_id = r.id and l.revoked_at is null
     where p.message_id = p_message_id
     order by a.floor nulls last, lpad(a.room_number, 20, '0'), r.full_name, r.id;
end;
$$;

create or replace function private.mark_message_recipient(
  p_message_id uuid, p_resident_id uuid, p_state text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_hostel_member(
    (select m.hostel_id from public.resident_messages m where m.id = p_message_id));
  if p_state is null or p_state not in ('opened', 'skipped', 'undo') then
    raise exception 'Unknown state' using errcode = 'P0001', hint = 'message_state';
  end if;
  update public.resident_message_recipients p
     set opened_at = case when p_state = 'opened' then now() end,
         opened_by_name = case when p_state = 'opened' then private.actor_name() end,
         skipped_at = case when p_state = 'skipped' then now() end
   where p.message_id = p_message_id and p.resident_id = p_resident_id;
  if not found then
    raise exception 'Not on the list' using errcode = 'P0001', hint = 'message_recipient';
  end if;
end;
$$;

-- The last 20, with how far each has got.
create or replace function public.resident_message_list(p_hostel_id uuid)
returns table (
  id uuid, title text, audience text, created_by_name text, created_at timestamptz,
  people bigint, opened bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select m.id, m.title, m.audience, m.created_by_name, m.created_at,
         (select count(*) from public.resident_message_recipients p where p.message_id = m.id),
         (select count(*) from public.resident_message_recipients p
           where p.message_id = m.id and p.opened_at is not null)
    from public.resident_messages m
   where m.hostel_id = p_hostel_id
   order by m.created_at desc, m.id
   limit 20;
$$;

create or replace function private.purge_resident_messages()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  purged integer;
begin
  delete from public.resident_messages where created_at < now() - interval '90 days';
  get diagnostics purged = row_count;
  return purged;
end;
$$;
select cron.schedule('purge-resident-messages', '58 3 * * *',
                     $$select private.purge_resident_messages()$$);

-- ---------------------------------------------------------------------------
-- Erasure and export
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
  delete from public.resident_message_recipients where resident_id = old.id;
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
    'gateway_settlements', coalesce((select jsonb_agg(to_jsonb(t)) from public.gateway_settlements t where t.hostel_id = p_hostel_id), '[]'),
    'upi_account', (select to_jsonb(t) from public.upi_accounts t where t.hostel_id = p_hostel_id),
    'upi_account_changes', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.upi_account_changes t where t.hostel_id = p_hostel_id), '[]'),
    'upi_claims', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.upi_claims t where t.hostel_id = p_hostel_id), '[]'),
    'resident_messages', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.resident_messages t where t.hostel_id = p_hostel_id), '[]'),
    'resident_message_recipients', coalesce((select jsonb_agg(to_jsonb(t)) from public.resident_message_recipients t where t.hostel_id = p_hostel_id), '[]'),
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


-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------
create or replace function public.message_audience(
  p_hostel_id uuid, p_audience text default 'everyone', p_value text default null)
returns table (
  resident_id uuid, full_name text, room_id uuid, room_number text, floor integer,
  has_phone boolean, owed bigint, overdue boolean)
language sql stable security invoker set search_path = ''
as $$ select * from private.resident_message_audience(p_hostel_id, p_audience, p_value); $$;
create or replace function public.create_resident_message(
  p_hostel_id uuid, p_title text, p_body text, p_audience text, p_value text default null)
returns uuid language sql security invoker set search_path = ''
as $$ select private.create_resident_message(p_hostel_id, p_title, p_body, p_audience, p_value); $$;
create or replace function public.resident_message_sheet(p_message_id uuid)
returns table (
  resident_id uuid, full_name text, room_number text, phone text, owed bigint,
  link_token text, here boolean, opened_at timestamptz, opened_by_name text,
  skipped_at timestamptz)
language sql stable security invoker set search_path = ''
as $$ select * from private.resident_message_sheet(p_message_id); $$;
create or replace function public.mark_message_recipient(
  p_message_id uuid, p_resident_id uuid, p_state text)
returns void language sql security invoker set search_path = ''
as $$ select private.mark_message_recipient(p_message_id, p_resident_id, p_state); $$;

revoke execute on function
  private.message_audience(uuid, text, text), private.purge_resident_messages(),
  private.resident_message_audience(uuid, text, text),
  private.create_resident_message(uuid, text, text, text, text),
  private.resident_message_sheet(uuid), private.mark_message_recipient(uuid, uuid, text),
  public.message_audience(uuid, text, text),
  public.create_resident_message(uuid, text, text, text, text),
  public.resident_message_sheet(uuid), public.mark_message_recipient(uuid, uuid, text),
  public.resident_message_list(uuid)
  from public, anon, authenticated;
grant execute on function
  private.resident_message_audience(uuid, text, text),
  private.create_resident_message(uuid, text, text, text, text),
  private.resident_message_sheet(uuid), private.mark_message_recipient(uuid, uuid, text),
  public.message_audience(uuid, text, text),
  public.create_resident_message(uuid, text, text, text, text),
  public.resident_message_sheet(uuid), public.mark_message_recipient(uuid, uuid, text),
  public.resident_message_list(uuid)
  to authenticated;

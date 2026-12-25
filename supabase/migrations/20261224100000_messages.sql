-- EP-11: messages to residents, workers and owners.
--
-- * Fee reminders before the due date and while something is overdue.
-- * A receipt by SMS for every payment, advance and deposit received.
-- * A note when a resident gets, changes or leaves a bed, and an email to
--   the owner when staff did it.
-- * Missed complaint targets: the worker first, the owner an hour later.
-- * A log of every SMS, with why it failed and a way to send it again.
--
-- Everything goes through sms_outbox and email_outbox, so nothing here talks
-- to a provider: with none configured, messages wait and then expire.
-- Messages to residents cost the owner money and reach real people, so each
-- kind is off until the owner turns it on.

set check_function_bodies = off;

-- ---------------------------------------------------------------------------
-- What each hostel sends
-- ---------------------------------------------------------------------------
create table public.message_settings (
  hostel_id uuid primary key references public.hostels (id) on delete cascade,
  fee_reminders boolean not null default false,
  remind_days_before integer not null default 3,
  overdue_every_days integer not null default 7,
  overdue_max integer not null default 3,
  receipts boolean not null default false,
  stay_messages boolean not null default false,
  owner_stay_emails boolean not null default false,
  escalation_alerts boolean not null default true,
  updated_at timestamptz not null default now(),

  constraint message_settings_before_range check (remind_days_before between 0 and 10),
  constraint message_settings_every_range check (overdue_every_days between 1 and 30),
  constraint message_settings_max_range check (overdue_max between 1 and 10)
);

comment on table public.message_settings is
  'Which messages a hostel sends. No row means the defaults: only missed-target alerts.';

create trigger message_settings_set_updated_at
  before update on public.message_settings
  for each row execute function private.set_updated_at();
create trigger message_settings_require_account_can_write
  before insert or update or delete on public.message_settings
  for each row execute function private.require_account_can_write();

alter table public.message_settings enable row level security;
revoke all on public.message_settings from anon, authenticated;
grant select on public.message_settings to authenticated;
grant insert (hostel_id, fee_reminders, remind_days_before, overdue_every_days, overdue_max,
              receipts, stay_messages, owner_stay_emails, escalation_alerts)
  on public.message_settings to authenticated;
grant update (hostel_id, fee_reminders, remind_days_before, overdue_every_days, overdue_max,
              receipts, stay_messages, owner_stay_emails, escalation_alerts)
  on public.message_settings to authenticated;

create policy "message settings: members read"
  on public.message_settings for select to authenticated
  using (hostel_id in (select private.user_hostel_ids()));
create policy "message settings: owners add"
  on public.message_settings for insert to authenticated
  with check (hostel_id in (select private.user_owned_hostel_ids()));
create policy "message settings: owners change"
  on public.message_settings for update to authenticated
  using (hostel_id in (select private.user_owned_hostel_ids()))
  with check (hostel_id in (select private.user_owned_hostel_ids()));

-- ---------------------------------------------------------------------------
-- The outbox: who a message is about, and when it stops being worth sending
-- ---------------------------------------------------------------------------
alter table public.sms_outbox
  add column resident_id uuid,
  add column invoice_id uuid,
  add column expires_at timestamptz not null default now() + interval '7 days',
  add column cancelled_at timestamptz,
  drop constraint sms_outbox_kind_valid,
  add constraint sms_outbox_kind_valid check (kind in (
    'resident_code', 'complaint_update', 'fee_due', 'fee_overdue', 'payment_receipt',
    'stay_started', 'stay_ended', 'complaint_overdue')),
  add constraint sms_outbox_resident_fkey foreign key (hostel_id, resident_id)
    references public.residents (hostel_id, id) on delete cascade,
  add constraint sms_outbox_invoice_fkey foreign key (hostel_id, invoice_id)
    references public.invoices (hostel_id, id) on delete cascade;

create index sms_outbox_hostel_idx on public.sms_outbox (hostel_id, created_at desc);
create index sms_outbox_resident_idx on public.sms_outbox (resident_id, kind, created_at desc)
  where resident_id is not null;
create index sms_outbox_invoice_idx on public.sms_outbox (invoice_id) where invoice_id is not null;

-- Owners read their hostel's log. variables stays hidden: a complaint
-- update's hold the resident's private tracking link.
grant select (id, hostel_id, resident_id, to_phone, kind, preview, created_at, attempts,
              last_error, sent_at, expires_at, cancelled_at)
  on public.sms_outbox to authenticated;
create policy "sms outbox: owners read"
  on public.sms_outbox for select to authenticated
  using (hostel_id in (select private.user_owned_hostel_ids()));

alter table public.email_outbox
  drop constraint email_outbox_kind_valid,
  add constraint email_outbox_kind_valid check (kind in (
    'hostel_suspended', 'hostel_restored', 'trial_reminder', 'trial_ended', 'payment_failed',
    'grace_ending', 'account_read_only', 'subscription_activated', 'subscription_cancelled',
    'billing_invoice', 'billing_credit_note', 'complaint_overdue', 'stay_notice'));

-- ---------------------------------------------------------------------------
-- Queueing
-- ---------------------------------------------------------------------------
create or replace function private.sms_rupees(p_paise bigint)
returns text
language sql
immutable
set search_path = ''
as $$
  select 'Rs ' || case when p_paise % 100 = 0 then (p_paise / 100)::text
                       else to_char(p_paise / 100.0, 'FM9999999990.00') end;
$$;

-- Bulk imports write history, not news: nobody is told about it.
create or replace function private.is_importing()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(current_setting('hostel_erp.importing', true), '') = '1';
$$;

create or replace function private.queue_sms(
  p_hostel_id uuid,
  p_kind text,
  p_phone text,
  p_variables text[],
  p_preview text,
  p_dedupe_key text,
  p_resident_id uuid default null,
  p_invoice_id uuid default null,
  p_keep interval default interval '7 days'
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_phone is null or private.is_importing() then
    return false;
  end if;
  insert into public.sms_outbox
    (hostel_id, to_phone, kind, variables, preview, dedupe_key, resident_id, invoice_id, expires_at)
  values (p_hostel_id, p_phone, p_kind, p_variables, p_preview, p_dedupe_key, p_resident_id,
          p_invoice_id, now() + p_keep)
  on conflict (dedupe_key) where dedupe_key is not null do nothing;
  return found;
end;
$$;

-- ---------------------------------------------------------------------------
-- Fee reminders
-- ---------------------------------------------------------------------------
-- Once a day. Each invoice gets one reminder before its due date; a resident
-- with anything overdue gets one message for the total, repeated every few
-- days up to the hostel's limit. Cheques waiting to clear count as paid.
create or replace function private.queue_fee_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := private.today_ist();
  item record;
  total integer := 0;
begin
  for item in
    select b.id as invoice_id, b.hostel_id, b.resident_id, b.due_date, r.phone,
           left(h.name, 30) as hostel_name,
           b.balance - b.pending_cheques as owed
      from public.message_settings s
      join public.hostels h on h.id = s.hostel_id and h.status = 'active'
      join public.invoice_balances b on b.hostel_id = h.id
      join public.residents r on r.id = b.resident_id
     where s.fee_reminders
       and private.account_can_write(h.owner_id)
       and b.status = 'issued'
       and b.due_date between today and today + s.remind_days_before
       and b.balance - b.pending_cheques > 0
       and r.phone is not null and r.status <> 'blocked'
  loop
    if private.queue_sms(
      item.hostel_id, 'fee_due', item.phone,
      array[private.sms_rupees(item.owed), item.hostel_name, to_char(item.due_date, 'DD Mon YYYY')],
      private.sms_rupees(item.owed) || ' due on ' || to_char(item.due_date, 'DD Mon YYYY'),
      'fee_due:' || item.invoice_id, item.resident_id, item.invoice_id, interval '2 days'
    ) then
      total := total + 1;
    end if;
  end loop;

  for item in
    select b.hostel_id, b.resident_id, r.phone, left(h.name, 30) as hostel_name,
           sum(b.balance - b.pending_cheques) as owed, min(b.due_date) as since,
           s.overdue_every_days, s.overdue_max
      from public.message_settings s
      join public.hostels h on h.id = s.hostel_id and h.status = 'active'
      join public.invoice_balances b on b.hostel_id = h.id
      join public.residents r on r.id = b.resident_id
     where s.fee_reminders
       and private.account_can_write(h.owner_id)
       and b.status = 'issued'
       and b.due_date < today
       and b.balance - b.pending_cheques > 0
       and r.phone is not null and r.status <> 'blocked'
     group by b.hostel_id, b.resident_id, r.phone, h.name, s.overdue_every_days, s.overdue_max
  loop
    if (select count(*) >= item.overdue_max
               or max((o.created_at at time zone 'Asia/Kolkata')::date) > today - item.overdue_every_days
          from public.sms_outbox o
         where o.resident_id = item.resident_id and o.kind = 'fee_overdue'
           and o.cancelled_at is null
           and (o.created_at at time zone 'Asia/Kolkata')::date > item.since) then
      continue;
    end if;
    if private.queue_sms(
      item.hostel_id, 'fee_overdue', item.phone,
      array[private.sms_rupees(item.owed), item.hostel_name, to_char(item.since, 'DD Mon YYYY')],
      private.sms_rupees(item.owed) || ' overdue since ' || to_char(item.since, 'DD Mon YYYY'),
      'fee_overdue:' || item.resident_id || ':' || today, item.resident_id, null, interval '2 days'
    ) then
      total := total + 1;
    end if;
  end loop;
  return total;
end;
$$;

-- 07:30 in India, before the morning delivery run.
select cron.schedule('queue-fee-reminders', '0 2 * * *', $$select private.queue_fee_reminders()$$);

-- A reminder still waiting when the money arrives must not go out.
create or replace function private.cancel_paid_reminders(p_resident_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.sms_outbox o
     set cancelled_at = now()
   where o.resident_id = p_resident_id and o.sent_at is null and o.cancelled_at is null
     and case o.kind
           when 'fee_due' then not exists (
             select 1 from public.invoice_balances b
              where b.id = o.invoice_id and b.status = 'issued' and b.balance - b.pending_cheques > 0)
           -- The total changed, so the amount in the message is wrong.
           when 'fee_overdue' then true
           else false
         end;
$$;

-- ---------------------------------------------------------------------------
-- Receipts
-- ---------------------------------------------------------------------------
create or replace function private.queue_receipt(
  p_hostel_id uuid, p_resident_id uuid, p_amount integer, p_number text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  who record;
  owed bigint;
begin
  if p_number is null or not exists (
    select 1 from public.message_settings s where s.hostel_id = p_hostel_id and s.receipts
  ) then
    return;
  end if;
  select r.phone, left(h.name, 30) as hostel_name into who
    from public.residents r join public.hostels h on h.id = r.hostel_id
   where r.id = p_resident_id;
  owed := coalesce((select sum(b.balance) from public.invoice_balances b
                     where b.resident_id = p_resident_id and b.status = 'issued'), 0);
  perform private.queue_sms(
    p_hostel_id, 'payment_receipt', who.phone,
    array[private.sms_rupees(p_amount), who.hostel_name, p_number, private.sms_rupees(owed)],
    'Receipt ' || p_number || ' for ' || private.sms_rupees(p_amount),
    'payment_receipt:' || p_hostel_id || ':' || p_number, p_resident_id);
end;
$$;

-- These run when the transaction commits, so the balance in the message
-- already includes any credit the same action applied.
create or replace function private.payments_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  p record;
begin
  select pm.*, i.resident_id into p
    from public.payments pm join public.invoices i on i.id = pm.invoice_id
   where pm.id = new.id;
  if p.id is null then
    return null;
  end if;
  perform private.cancel_paid_reminders(p.resident_id);
  if p.voided_at is null and p.mode not in ('credit', 'deposit')
     and (p.mode <> 'cheque' or p.cleared_on is not null) then
    perform private.queue_receipt(p.hostel_id, p.resident_id, p.amount, p.number);
  end if;
  return null;
end;
$$;

create constraint trigger payments_notify
  after insert or update of cleared_on on public.payments
  deferrable initially deferred
  for each row execute function private.payments_notify();

create or replace function private.receipts_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kind = 'received' then
    perform private.queue_receipt(new.hostel_id, new.resident_id, new.amount, new.number);
  end if;
  return null;
end;
$$;

create constraint trigger resident_credit_notify
  after insert on public.resident_credit
  deferrable initially deferred
  for each row execute function private.receipts_notify();
create constraint trigger deposit_ledger_notify
  after insert on public.deposit_ledger
  deferrable initially deferred
  for each row execute function private.receipts_notify();

create or replace function private.invoices_cancel_reminders()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.cancel_paid_reminders(new.resident_id);
  return null;
end;
$$;

create trigger invoices_cancel_reminders
  after update of status on public.invoices
  for each row when (new.status = 'void' and old.status <> 'void')
  execute function private.invoices_cancel_reminders();

-- ---------------------------------------------------------------------------
-- Getting, changing and leaving a bed
-- ---------------------------------------------------------------------------
create or replace function private.allocation_events_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.message_settings;
  d record;
  started boolean := new.action in ('allocated', 'transferred_in');
begin
  if new.action = 'transferred_out' or private.is_importing() then
    return null;
  end if;
  select * into s from public.message_settings ms where ms.hostel_id = new.hostel_id;
  if s.hostel_id is null then
    return null;
  end if;
  select r.full_name, r.phone, h.name as hostel_name, h.owner_id, b.bed_label
    into d
    from public.residents r
    join public.hostels h on h.id = r.hostel_id
    join public.beds b on b.id = new.bed_id
   where r.id = new.resident_id;

  if s.stay_messages then
    perform private.queue_sms(
      new.hostel_id,
      case when started then 'stay_started' else 'stay_ended' end,
      d.phone,
      array[left(d.hostel_name, 30), d.bed_label, to_char(new.effective_date, 'DD Mon YYYY')],
      'Bed ' || d.bed_label || case when started then ' from ' else ' until ' end
        || to_char(new.effective_date, 'DD Mon YYYY'),
      'stay:' || new.id, new.resident_id);
  end if;

  -- The owner needs no email about what they just did themselves.
  if s.owner_stay_emails and new.actor_id is distinct from d.owner_id then
    perform private.queue_owner_email(
      d.owner_id, 'stay_notice',
      d.hostel_name || ': ' || case new.action when 'allocated' then 'new resident in bed '
                                               when 'transferred_in' then 'resident moved to bed '
                                               else 'resident left bed ' end || d.bed_label,
      d.full_name || case new.action when 'allocated' then ' was given bed '
                                     when 'transferred_in' then ' moved to bed '
                                     else ' left bed ' end || d.bed_label
        || ' on ' || to_char(new.effective_date, 'DD Mon YYYY')
        || '. Recorded by ' || coalesce(new.actor_name, 'the system') || '.',
      'stay_notice:' || new.id);
  end if;
  return null;
end;
$$;

create trigger allocation_events_notify
  after insert on public.allocation_events
  for each row execute function private.allocation_events_notify();

-- ---------------------------------------------------------------------------
-- Missed complaint targets (E15-T8)
-- ---------------------------------------------------------------------------
alter table public.complaints add column owner_alerted_at timestamptz;

create or replace function private.escalate_complaints()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  item record;
  total integer := 0;
begin
  for item in
    select l.id, l.number, l.title, l.responded_at, l.respond_due, l.hostel_id,
           left(h.name, 30) as hostel_name, w.phone as worker_phone,
           coalesce(s.escalation_alerts, true) as alerts
      from public.complaint_list l
      join public.complaints c on c.id = l.id
      join public.hostels h on h.id = l.hostel_id
      left join public.workers w on w.id = c.worker_id
      left join public.message_settings s on s.hostel_id = l.hostel_id
     where l.target_state = 'overdue' and c.escalated_at is null
  loop
    update public.complaints set escalated_at = now() where id = item.id;
    perform private.log_complaint(
      item.id, 'escalated',
      case when item.responded_at is null and now() > item.respond_due
           then 'Missed the response target'
           else 'Missed the resolution target' end,
      p_actor_name => 'Automatic');
    if item.alerts then
      perform private.queue_sms(
        item.hostel_id, 'complaint_overdue', item.worker_phone,
        array[item.number::text, item.hostel_name, left(item.title, 30)],
        'Complaint #' || item.number || ' is overdue (to the worker)',
        'complaint_overdue:' || item.id || ':' || extract(epoch from now())::bigint,
        p_keep => interval '1 day');
    end if;
    total := total + 1;
  end loop;

  -- Still overdue an hour after the worker was told, or nobody to tell.
  for item in
    select c.id, l.number, l.title, l.room_number, l.area, l.worker_name, c.escalated_at,
           h.owner_id, h.name as hostel_name
      from public.complaint_list l
      join public.complaints c on c.id = l.id
      join public.hostels h on h.id = l.hostel_id
      left join public.message_settings s on s.hostel_id = l.hostel_id
     where l.target_state = 'overdue'
       and c.escalated_at is not null
       and (c.owner_alerted_at is null or c.owner_alerted_at < c.escalated_at)
       and (c.worker_id is null or c.escalated_at <= now() - interval '1 hour')
       and coalesce(s.escalation_alerts, true)
  loop
    update public.complaints set owner_alerted_at = now() where id = item.id;
    perform private.queue_owner_email(
      item.owner_id, 'complaint_overdue',
      item.hostel_name || ': complaint #' || item.number || ' is overdue',
      'Complaint #' || item.number || ', "' || item.title || '"'
        || coalesce(', room ' || item.room_number, ', ' || item.area, '')
        || ', has missed its target. '
        || case when item.worker_name is null then 'Nobody is assigned to it.'
                else item.worker_name || ' is assigned to it.' end,
      'complaint_overdue:' || item.id || ':' || extract(epoch from item.escalated_at)::bigint);
  end loop;
  return total;
end;
$$;

-- Complaints that were already escalated are old news.
update public.complaints set owner_alerted_at = now() where escalated_at is not null;

-- ---------------------------------------------------------------------------
-- The log: send again, forget, and clean up
-- ---------------------------------------------------------------------------
create or replace function private.retry_message(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.sms_outbox
     set attempts = 0, last_error = null, expires_at = now() + interval '2 days'
   where id = p_id
     and hostel_id in (select private.user_owned_hostel_ids())
     and kind <> 'resident_code'
     and sent_at is null and cancelled_at is null
     and (last_error is not null or expires_at <= now());
  if not found then
    raise exception 'This message cannot be sent again' using errcode = 'P0001', hint = 'message_not_retryable';
  end if;
end;
$$;

create or replace function public.retry_message(p_id uuid)
returns void
language sql
set search_path = ''
as $$ select private.retry_message(p_id); $$;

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
  return null;
end;
$$;

create trigger residents_erase_messages
  after update of erased_at on public.residents
  for each row when (old.erased_at is null and new.erased_at is not null)
  execute function private.residents_erase_messages();

-- The log is for checking what went out lately, not a record to keep.
select cron.schedule('purge-message-log', '47 3 * * *',
  $$delete from public.sms_outbox where created_at < now() - interval '180 days'$$);

-- Erasure must work while an account is read-only. Users have no delete
-- grant on either table, so only definer functions reach this.
drop trigger sms_outbox_require_account_can_write on public.sms_outbox;
create trigger sms_outbox_require_account_can_write
  before insert or update on public.sms_outbox
  for each row execute function private.require_account_can_write();
drop trigger resident_codes_require_account_can_write on public.resident_codes;
create trigger resident_codes_require_account_can_write
  before insert or update on public.resident_codes
  for each row execute function private.require_account_can_write();

revoke execute on function private.sms_rupees(bigint), private.is_importing(),
  private.queue_sms(uuid, text, text, text[], text, text, uuid, uuid, interval),
  private.queue_fee_reminders(), private.cancel_paid_reminders(uuid),
  private.queue_receipt(uuid, uuid, integer, text), private.payments_notify(),
  private.receipts_notify(), private.invoices_cancel_reminders(),
  private.allocation_events_notify(), private.retry_message(uuid),
  private.residents_erase_messages() from public;
revoke execute on function public.retry_message(uuid) from public, anon;
grant execute on function private.retry_message(uuid), public.retry_message(uuid) to authenticated;
grant execute on function private.queue_fee_reminders() to service_role;

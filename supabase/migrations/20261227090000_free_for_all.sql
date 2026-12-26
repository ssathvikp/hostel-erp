-- Hostel ERP is free for everyone while billing_settings.free_for_all is on.
--
-- Without it an account becomes read-only when its trial ends. The switch
-- affects payment only: suspending a hostel, closing an account and erasing
-- data work as before. Every subscription is kept as it is, so charging can
-- start again; owners without a paid plan then get a new trial first.

alter table public.billing_settings
  add column if not exists free_for_all boolean not null default true;

comment on column public.billing_settings.free_for_all is
  'While true nobody pays: no trial end, no plan limits, no billing emails.';

create or replace function private.free_for_all()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select b.free_for_all from public.billing_settings b), false);
$$;

-- What account_can_write() was until now: a running trial or a paid plan.
create or replace function private.account_is_paid_up(p_owner_id uuid)
returns boolean
language sql
stable security definer
set search_path = ''
as $$
  select coalesce((
    select case s.status
             when 'trialing' then s.trial_ends_at > now()
             when 'active' then not (s.cancel_at_period_end
                                     and s.current_period_end is not null
                                     and s.current_period_end <= now())
             when 'past_due' then s.past_due_since
                                  + make_interval(days => (select b.grace_days from public.billing_settings b))
                                  > now()
             else false
           end
      from public.subscriptions s
     where s.owner_id = p_owner_id
  ), false);
$$;


create or replace function private.account_can_write(p_owner_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.free_for_all() or private.account_is_paid_up(p_owner_id);
$$;

create or replace function private.check_plan_limit(p_owner_id uuid, p_what text)
returns void
language plpgsql
stable security definer
set search_path = ''
as $$
declare
  plan public.plans := private.account_plan(p_owner_id);
  usage jsonb;
  limit_value integer;
begin
  if plan.id is null or private.free_for_all() then
    return;
  end if;
  limit_value := case p_what
                   when 'beds' then plan.max_beds
                   when 'hostels' then plan.max_hostels
                   when 'staff' then plan.max_staff
                 end;
  if limit_value is null then
    return;
  end if;
  usage := private.account_usage(p_owner_id);
  if (usage ->> p_what)::integer > limit_value then
    raise exception 'Your % plan allows up to % %', plan.name, limit_value,
      case p_what when 'beds' then 'beds' when 'hostels' then case limit_value when 1 then 'hostel' else 'hostels' end
                  else 'staff accounts' end
      using errcode = 'P0001', hint = 'plan_limit_' || p_what,
            detail = json_build_object('limit', limit_value, 'plan', plan.name)::text;
  end if;
end;
$$;


create or replace function private.invite_staff(p_hostel_id uuid, p_email text, p_full_name text, p_phone text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner uuid := auth.uid();
  plan public.plans;
  token text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  perform private.require_owned_hostel(p_hostel_id);
  if (select h.status from public.hostels h where h.id = p_hostel_id) <> 'active' then
    raise exception 'This hostel is not active' using errcode = 'P0001', hint = 'hostel_suspended';
  end if;
  -- Say so now rather than when the invited person has typed everything in.
  plan := private.account_plan(owner);
  if plan.max_staff is not null and not private.free_for_all()
     and (private.account_usage(owner) ->> 'staff')::integer >= plan.max_staff then
    raise exception 'Your % plan allows up to % staff accounts', plan.name, plan.max_staff
      using errcode = 'P0001', hint = 'plan_limit_staff';
  end if;
  -- A new invitation replaces the last one, so only one link ever works.
  update public.staff_invitations set revoked_at = now()
   where hostel_id = p_hostel_id and email = lower(btrim(p_email))
     and accepted_at is null and revoked_at is null;
  insert into public.staff_invitations (hostel_id, email, full_name, phone, token_hash)
  values (p_hostel_id, lower(btrim(p_email)), btrim(p_full_name), p_phone, private.hash_token(token));
  return token;
end;
$$;


create or replace function private.account_state(p_owner_id uuid)
returns jsonb
language sql
stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'status', s.status,
    'can_write', private.account_can_write(s.owner_id),
    'free', private.free_for_all(),
    'plan_code', p.code,
    'plan_name', p.name,
    'trial_ends_at', s.trial_ends_at,
    'current_period_end', s.current_period_end,
    'cancel_at_period_end', s.cancel_at_period_end,
    'grace_ends_at', case when s.status = 'past_due' then
      s.past_due_since + make_interval(days => (select b.grace_days from public.billing_settings b))
    end,
    'complimentary', s.complimentary
  )
  from public.subscriptions s
  join public.plans p on p.id = s.plan_id
  where s.owner_id = p_owner_id;
$$;


create or replace function private.billing_overview()
returns jsonb
language plpgsql
stable security definer
set search_path = ''
as $$
declare
  owner uuid := private.require_owner_account();
  s public.subscriptions;
  usage jsonb := private.account_usage(owner);
  beds integer := (usage ->> 'beds')::integer;
  settings public.billing_settings;
begin
  select * into s from public.subscriptions where owner_id = owner;
  select * into settings from public.billing_settings;
  if s.id is null then
    return null;
  end if;
  return jsonb_build_object(
    'subscription', jsonb_build_object(
      'id', s.id, 'status', s.status, 'billing_interval', s.billing_interval,
      'trial_ends_at', s.trial_ends_at, 'current_period_start', s.current_period_start,
      'current_period_end', s.current_period_end, 'amount', s.amount,
      'amount_with_gst', private.with_gst(s.amount),
      'cancel_at_period_end', s.cancel_at_period_end, 'cancel_reason', s.cancel_reason,
      'past_due_since', s.past_due_since, 'complimentary', s.complimentary,
      'has_gateway', s.gateway_subscription_id is not null,
      'pending_plan', (select p.name from public.plans p where p.id = s.pending_plan_id),
      'pending_interval', s.pending_interval,
      'checkout_started_at', s.checkout_started_at,
      'can_write', private.account_can_write(owner),
      'grace_ends_at', case when s.status = 'past_due'
                            then s.past_due_since + make_interval(days => settings.grace_days) end
    ),
    'plan', private.plan_offer((select p from public.plans p where p.id = s.plan_id), beds),
    'usage', usage,
    'plans', coalesce((
      select jsonb_agg(private.plan_offer(p, beds) order by p.sort_order, p.name)
        from public.plans p where p.is_public and p.is_active
    ), '[]'::jsonb),
    'gst_rate_bps', settings.gst_rate_bps,
    'grace_days', settings.grace_days,
    'free', settings.free_for_all,
    'profile', (select to_jsonb(b) - 'owner_id' from public.billing_profiles b where b.owner_id = owner),
    'invoices', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id, 'kind', i.kind, 'number', i.number, 'issued_at', i.issued_at,
        'description', i.description, 'total', i.total
      ) order by i.issued_at desc)
        from public.platform_invoices i where i.owner_id = owner
    ), '[]'::jsonb),
    'history', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.created_at desc)
        from (select e.created_at, e.source, e.from_status, e.to_status,
                     (select p.name from public.plans p where p.id = e.to_plan_id) as plan, e.reason
                from public.subscription_events e
               where e.owner_id = owner
               order by e.created_at desc limit 20) x
    ), '[]'::jsonb)
  );
end;
$$;


create or replace function private.billing_run()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  settings public.billing_settings;
  s record;
  reminders integer := 0;
  read_only integer := 0;
  ended integer := 0;
  days_left integer;
begin
  select * into settings from public.billing_settings;
  -- Nobody owes anything: send no reminder and end no trial or plan.
  if settings.free_for_all then
    return jsonb_build_object('reminders', 0, 'read_only', 0, 'ended', 0);
  end if;
  perform private.billing_source('job', null);

  -- Trial reminders 7, 3 and 1 days before the end.
  for s in
    select * from public.subscriptions
     where status = 'trialing' and trial_ends_at > now() and trial_ends_at <= now() + interval '7 days'
  loop
    days_left := case when s.trial_ends_at <= now() + interval '1 day' then 1
                      when s.trial_ends_at <= now() + interval '3 days' then 3
                      else 7 end;
    perform private.queue_owner_email(
      s.owner_id, 'trial_reminder',
      'Your Hostel ERP trial ends in ' || days_left || case days_left when 1 then ' day' else ' days' end,
      'Your free trial ends on ' || to_char(s.trial_ends_at at time zone 'Asia/Kolkata', 'DD Mon YYYY')
      || '. Choose a plan under Settings, Billing to keep working without interruption. If you do not, '
      || 'your account becomes read-only: nothing is deleted.',
      'trial_reminder:' || s.id || ':' || days_left || ':' || (s.trial_ends_at::date)::text
    );
    reminders := reminders + 1;
  end loop;

  -- Trials that ended without a plan become read-only, never deleted.
  for s in select * from public.subscriptions where status = 'trialing' and trial_ends_at <= now() loop
    update public.subscriptions set status = 'read_only' where id = s.id;
    perform private.queue_owner_email(
      s.owner_id, 'trial_ended', 'Your Hostel ERP trial has ended',
      'Your free trial has ended and your account is now read-only. Your data is safe: you can view, '
      || 'print and export it. Choose a plan under Settings, Billing to start working again.',
      'trial_ended:' || s.id || ':' || (s.trial_ends_at::date)::text
    );
    read_only := read_only + 1;
  end loop;

  -- Failed payments: a warning two days before the grace period ends, then
  -- read-only when it does. Paying at any point restores access at once.
  for s in
    select * from public.subscriptions
     where status = 'past_due'
       and past_due_since + make_interval(days => settings.grace_days) <= now() + interval '2 days'
       and past_due_since + make_interval(days => settings.grace_days) > now()
  loop
    perform private.queue_owner_email(
      s.owner_id, 'grace_ending', 'Action needed: your Hostel ERP account becomes read-only soon',
      'We still have not been able to collect your subscription payment. On '
      || to_char((s.past_due_since + make_interval(days => settings.grace_days)) at time zone 'Asia/Kolkata', 'DD Mon YYYY')
      || ' your account becomes read-only. Update your payment method under Settings, Billing.',
      'grace_ending:' || s.id || ':' || s.past_due_since::text
    );
    reminders := reminders + 1;
  end loop;

  for s in
    select * from public.subscriptions
     where status = 'past_due' and past_due_since + make_interval(days => settings.grace_days) <= now()
  loop
    update public.subscriptions set status = 'read_only', past_due_since = null where id = s.id;
    perform private.queue_owner_email(
      s.owner_id, 'account_read_only', 'Your Hostel ERP account is now read-only',
      'We could not collect your subscription payment, so your account is now read-only. Nothing has '
      || 'been deleted. Pay under Settings, Billing and full access returns immediately.',
      'account_read_only:' || s.id || ':' || s.past_due_since::text
    );
    read_only := read_only + 1;
  end loop;

  -- Plans cancelled for the end of their period, and complimentary plans
  -- that have run out.
  for s in
    select * from public.subscriptions
     where status = 'active' and cancel_at_period_end
       and current_period_end is not null and current_period_end <= now()
  loop
    update public.subscriptions
       set status = case when s.complimentary then 'read_only' else 'cancelled' end
     where id = s.id;
    perform private.queue_owner_email(
      s.owner_id, 'subscription_cancelled', 'Your Hostel ERP plan has ended',
      'Your plan has ended and your account is now read-only. All of your data is kept. Choose a plan '
      || 'under Settings, Billing to work again.',
      'subscription_ended:' || s.id || ':' || s.current_period_end::text
    );
    ended := ended + 1;
  end loop;

  return jsonb_build_object('reminders', reminders, 'read_only', read_only, 'ended', ended);
end;
$$;


-- Charging starts again: nobody may find their account locked the same day.
create or replace function private.restart_trials()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  ends timestamptz := now() + make_interval(days => (select b.trial_days from public.billing_settings b));
  locked uuid[];
begin
  perform private.billing_source('admin', 'Hostel ERP is no longer free for everyone');
  update public.subscriptions
     set trial_ends_at = greatest(trial_ends_at, ends)
   where status = 'trialing';
  -- A payment that failed before or during the free period: full grace again.
  update public.subscriptions set past_due_since = now() where status = 'past_due';

  select array_agg(s.id) into locked
    from public.subscriptions s where not private.account_is_paid_up(s.owner_id);
  -- A plan that ran out during the free period is still 'active' until ended.
  update public.subscriptions set status = 'cancelled'
   where id = any (locked) and status = 'active';
  update public.subscriptions
     set status = 'trialing', trial_ends_at = ends, complimentary = false,
         cancel_at_period_end = false, cancel_reason = null
   where id = any (locked);
end;
$$;

create or replace function private.admin_save_billing_settings(p_settings jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  was_free boolean := private.free_for_all();
begin
  perform private.require_platform_admin();
  if not exists (select 1 from public.plans p where p.code = p_settings ->> 'trial_plan_code') then
    raise exception 'Choose an existing plan for trials' using errcode = 'P0001', hint = 'plan_not_found';
  end if;
  update public.billing_settings
     set trial_days = (p_settings ->> 'trial_days')::integer,
         trial_plan_code = p_settings ->> 'trial_plan_code',
         grace_days = (p_settings ->> 'grace_days')::integer,
         gst_rate_bps = (p_settings ->> 'gst_rate_bps')::integer,
         sac_code = p_settings ->> 'sac_code',
         seller_legal_name = nullif(btrim(p_settings ->> 'seller_legal_name'), ''),
         seller_address = nullif(btrim(p_settings ->> 'seller_address'), ''),
         seller_gstin = nullif(upper(btrim(p_settings ->> 'seller_gstin')), ''),
         seller_state_code = nullif(btrim(p_settings ->> 'seller_state_code'), ''),
         seller_email = nullif(btrim(p_settings ->> 'seller_email'), ''),
         terms_version = coalesce(nullif(btrim(p_settings ->> 'terms_version'), ''), terms_version),
         free_for_all = coalesce((p_settings ->> 'free_for_all')::boolean, free_for_all);
  if was_free and not private.free_for_all() then
    perform private.restart_trials();
  end if;
  perform private.admin_log('save_billing_settings', null, null, null, p_settings);
end;
$$;


-- Reminders that were waiting to go out would now be wrong.
delete from public.email_outbox
 where sent_at is null
   and kind in ('trial_reminder', 'trial_ended', 'grace_ending', 'account_read_only');

revoke execute on function private.free_for_all(), private.account_is_paid_up(uuid),
  private.restart_trials() from public, anon, authenticated;

-- The terms now say what "free" means; keep the version in step with
-- TERMS_VERSION in src/lib/legal.ts.
alter table public.billing_settings alter column terms_version set default '2026-12-27';
update public.billing_settings set terms_version = '2026-12-27' where terms_version = '2026-10-16';

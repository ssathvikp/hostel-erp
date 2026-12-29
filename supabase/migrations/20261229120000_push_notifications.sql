-- Free phone notifications ("web push"), for residents and for the hostel.
--
-- A row is one browser that agreed. It holds what is needed to reach that
-- browser, so it sits in the private schema and is reached only through the
-- functions below. It belongs either to a resident's link or to a signed-in
-- session, never to both:
--   * A link that is replaced, or a stay that ends, stops the notifications.
--     Whoever held an old link must never be sent the new one.
--   * Signing out stops them too, on that device alone.

create table private.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  language text not null default 'en',
  link_id uuid references public.resident_links (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  session_id uuid,
  created_at timestamptz not null default now(),
  constraint push_subscriptions_endpoint check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  constraint push_subscriptions_p256dh check (p256dh ~ '^[A-Za-z0-9_-]{80,100}$'),
  constraint push_subscriptions_auth check (auth ~ '^[A-Za-z0-9_-]{16,40}$'),
  constraint push_subscriptions_language check (language in ('en', 'hi', 'te', 'ta')),
  constraint push_subscriptions_one_owner check (
    (link_id is not null and user_id is null and session_id is null)
    or (link_id is null and user_id is not null and session_id is not null)
  )
);
create index push_subscriptions_link_idx on private.push_subscriptions (link_id);
create index push_subscriptions_user_idx on private.push_subscriptions (user_id);
alter table private.push_subscriptions enable row level security;
revoke all on private.push_subscriptions from public, anon, authenticated, service_role;

-- The days the morning reminders went out, so a second run sends nothing.
create table private.push_reminder_days (
  day date primary key
);
alter table private.push_reminder_days enable row level security;
revoke all on private.push_reminder_days from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Turning them on and off
-- ---------------------------------------------------------------------------

/** One browser belongs to whoever turned it on last. Five for each person. */
create function private.push_save(
  p_endpoint text, p_p256dh text, p_auth text, p_language text,
  p_link_id uuid, p_user_id uuid, p_session_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.push_subscriptions as s
         (endpoint, p256dh, auth, language, link_id, user_id, session_id)
  values (p_endpoint, p_p256dh, p_auth, p_language, p_link_id, p_user_id, p_session_id)
  on conflict (endpoint) do update
     set p256dh = excluded.p256dh, auth = excluded.auth, language = excluded.language,
         link_id = excluded.link_id, user_id = excluded.user_id,
         session_id = excluded.session_id, created_at = now();
  delete from private.push_subscriptions
   where id in (
     select id from private.push_subscriptions
      where link_id = p_link_id or user_id = p_user_id
      order by created_at desc, id offset 5
   );
end;
$$;

create function private.push_on(p_endpoint text, p_p256dh text, p_auth text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session uuid := nullif((select auth.jwt()) ->> 'session_id', '')::uuid;
begin
  if (select auth.uid()) is null or v_session is null
     or not exists (select 1 from private.user_hostel_ids()) then
    raise exception 'Sign in again' using errcode = '42501';
  end if;
  perform private.push_save(p_endpoint, p_p256dh, p_auth, 'en', null, (select auth.uid()), v_session);
end;
$$;

create function private.push_off(p_endpoint text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.push_subscriptions
   where endpoint = p_endpoint and user_id = (select auth.uid());
$$;

create function private.push_is_on(p_endpoint text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from private.push_subscriptions
     where endpoint = p_endpoint and user_id = (select auth.uid())
       and session_id::text = (select auth.jwt()) ->> 'session_id'
  );
$$;

create function private.resident_home_push_on(
  p_token text, p_endpoint text, p_p256dh text, p_auth text, p_language text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_resident_link(p_token, false);
  perform private.push_save(p_endpoint, p_p256dh, p_auth, p_language,
    (select l.id from public.resident_links l where l.token = p_token), null, null);
end;
$$;

create function private.resident_home_push_off(p_token text, p_endpoint text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.push_subscriptions s
   using public.resident_links l
   where s.endpoint = p_endpoint and s.link_id = l.id and l.token = p_token;
$$;

create function private.resident_home_push_is_on(p_token text, p_endpoint text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from private.push_subscriptions s
      join public.resident_links l on l.id = s.link_id
     where s.endpoint = p_endpoint and l.token = p_token and l.revoked_at is null
  );
$$;

-- ---------------------------------------------------------------------------
-- Who to reach. Only the server calls these.
-- ---------------------------------------------------------------------------

/** Residents staying in a hostel, or one of them. */
create function private.push_residents(p_hostel_id uuid, p_resident_id uuid)
returns table (id uuid, endpoint text, p256dh text, auth text, language text, hostel_name text, token text)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.endpoint, s.p256dh, s.auth, s.language, me.hostel_name, l.token
    from public.resident_links l
    join private.push_subscriptions s on s.link_id = l.id
   cross join lateral private.resident_by_link(l.token) me
   where l.hostel_id = p_hostel_id and l.revoked_at is null
     and (p_resident_id is null or l.resident_id = p_resident_id);
$$;

/** The owner, and the staff unless it is for the owner alone. */
create function private.push_members(p_hostel_id uuid, p_owner_only boolean)
returns table (id uuid, endpoint text, p256dh text, auth text, language text, hostel_name text, token text)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.endpoint, s.p256dh, s.auth, s.language, h.name::text, null::text
    from public.hostels h
    join public.profiles p on p.id = h.owner_id
      or (not p_owner_only and p.hostel_id = h.id and p.disabled_at is null)
    join private.push_subscriptions s on s.user_id = p.id
    join auth.sessions x on x.id = s.session_id and x.user_id = s.user_id
     and (x.not_after is null or x.not_after > now())
   where h.id = p_hostel_id and h.status = 'active';
$$;

/**
 * Residents with rent due in three days, due today, or three days late, and
 * nothing waiting for the hostel to confirm. Once a day: a second call
 * returns nobody. Also clears browsers that can no longer be reached.
 */
create function private.push_rent_reminders()
returns table (id uuid, endpoint text, p256dh text, auth text, language text, hostel_name text, token text, due_in integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := private.today_ist();
begin
  delete from private.push_subscriptions s
   where exists (select 1 from public.resident_links l
                  where l.id = s.link_id and l.revoked_at is not null)
      or (s.session_id is not null
          and not exists (select 1 from auth.sessions x where x.id = s.session_id));
  delete from private.push_reminder_days d where d.day < v_today - 30;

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

/** Browsers whose service says they are gone. */
create function private.push_forget(p_ids uuid[])
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.push_subscriptions where id = any (p_ids);
$$;

-- ---------------------------------------------------------------------------
-- What the API can call
-- ---------------------------------------------------------------------------

create function public.push_on(p_endpoint text, p_p256dh text, p_auth text)
returns void language sql security invoker set search_path = ''
as $$ select private.push_on(p_endpoint, p_p256dh, p_auth); $$;
create function public.push_off(p_endpoint text)
returns void language sql security invoker set search_path = ''
as $$ select private.push_off(p_endpoint); $$;
create function public.push_is_on(p_endpoint text)
returns boolean language sql stable security invoker set search_path = ''
as $$ select private.push_is_on(p_endpoint); $$;

create function public.resident_home_push_on(
  p_token text, p_endpoint text, p_p256dh text, p_auth text, p_language text
)
returns void language sql security invoker set search_path = ''
as $$ select private.resident_home_push_on(p_token, p_endpoint, p_p256dh, p_auth, p_language); $$;
create function public.resident_home_push_off(p_token text, p_endpoint text)
returns void language sql security invoker set search_path = ''
as $$ select private.resident_home_push_off(p_token, p_endpoint); $$;
create function public.resident_home_push_is_on(p_token text, p_endpoint text)
returns boolean language sql stable security invoker set search_path = ''
as $$ select private.resident_home_push_is_on(p_token, p_endpoint); $$;

create function public.push_residents(p_hostel_id uuid, p_resident_id uuid default null)
returns table (id uuid, endpoint text, p256dh text, auth text, language text, hostel_name text, token text)
language sql stable security invoker set search_path = ''
as $$ select * from private.push_residents(p_hostel_id, p_resident_id); $$;
create function public.push_members(p_hostel_id uuid, p_owner_only boolean)
returns table (id uuid, endpoint text, p256dh text, auth text, language text, hostel_name text, token text)
language sql stable security invoker set search_path = ''
as $$ select * from private.push_members(p_hostel_id, p_owner_only); $$;
create function public.push_rent_reminders()
returns table (id uuid, endpoint text, p256dh text, auth text, language text, hostel_name text, token text, due_in integer)
language sql security invoker set search_path = ''
as $$ select * from private.push_rent_reminders(); $$;
create function public.push_forget(p_ids uuid[])
returns void language sql security invoker set search_path = ''
as $$ select private.push_forget(p_ids); $$;

do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'private')
       and (p.proname like 'push\_%' or p.proname like 'resident\_home\_push\_%')
  loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
end;
$$;
grant execute on function
  public.push_on(text, text, text), private.push_on(text, text, text),
  public.push_off(text), private.push_off(text),
  public.push_is_on(text), private.push_is_on(text)
to authenticated;
grant execute on function
  public.resident_home_push_on(text, text, text, text, text),
  private.resident_home_push_on(text, text, text, text, text),
  public.resident_home_push_off(text, text), private.resident_home_push_off(text, text),
  public.resident_home_push_is_on(text, text), private.resident_home_push_is_on(text, text),
  public.push_residents(uuid, uuid), private.push_residents(uuid, uuid),
  public.push_members(uuid, boolean), private.push_members(uuid, boolean),
  public.push_rent_reminders(), private.push_rent_reminders(),
  public.push_forget(uuid[]), private.push_forget(uuid[])
to service_role;

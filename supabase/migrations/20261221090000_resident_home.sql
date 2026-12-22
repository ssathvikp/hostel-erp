-- The resident's home page: the owner's notices and food menu, the
-- resident's own room, and their complaints and questions.
--
-- Residents have no accounts. The hostel shares a personal link with each
-- resident (WhatsApp, or a QR code on the office screen). The link alone
-- says who they are, so it needs no SMS provider. It works only while the
-- resident holds a bed in an active hostel, and can be replaced at any time,
-- which stops the old one at once.
--
-- As with room codes, a resident's browser never talks to the database: the
-- resident_home_* functions run with the service role from the server, and
-- each checks the link itself.

set check_function_bodies = off;

-- ---------------------------------------------------------------------------
-- Notice board
-- ---------------------------------------------------------------------------
create table public.hostel_notices (
  id uuid primary key default gen_random_uuid(),
  hostel_id uuid not null references public.hostels (id) on delete cascade,
  kind text not null,
  title text not null,
  body text,
  -- One photo or PDF in the hostel-notices bucket, such as a printed menu.
  file_path text unique,
  pinned boolean not null default false,
  -- The last day it is shown (India date); null keeps it up until removed.
  show_until date,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  removed_at timestamptz,

  constraint hostel_notices_kind_valid check (kind in ('menu', 'notice', 'event', 'rules')),
  constraint hostel_notices_title_length check (char_length(btrim(title)) between 1 and 120),
  constraint hostel_notices_body_length check (char_length(btrim(body)) between 1 and 4000),
  constraint hostel_notices_has_content check (
    body is not null or file_path is not null or removed_at is not null
  ),
  constraint hostel_notices_path_format check (file_path like hostel_id::text || '/%')
);

comment on table public.hostel_notices is
  'What the owner posts for residents: the food menu, notices, events and house rules. Removed, never deleted.';

create index hostel_notices_live_idx
  on public.hostel_notices (hostel_id, pinned desc, created_at desc) where removed_at is null;

create trigger hostel_notices_set_updated_at
  before update on public.hostel_notices
  for each row execute function private.set_updated_at();

alter table public.hostel_notices enable row level security;
revoke all on public.hostel_notices from authenticated, anon;
grant select on public.hostel_notices to authenticated;
grant insert (hostel_id, kind, title, body, file_path, pinned, show_until)
  on public.hostel_notices to authenticated;
grant update (kind, title, body, file_path, pinned, show_until, removed_at)
  on public.hostel_notices to authenticated;

create policy "hostel notices: members read"
  on public.hostel_notices for select to authenticated
  using (hostel_id in (select private.user_hostel_ids()));
create policy "hostel notices: owners post"
  on public.hostel_notices for insert to authenticated
  with check (hostel_id in (select private.user_owned_hostel_ids()));
create policy "hostel notices: owners change"
  on public.hostel_notices for update to authenticated
  using (hostel_id in (select private.user_owned_hostel_ids()))
  with check (hostel_id in (select private.user_owned_hostel_ids()));

-- Files live at <hostel_id>/<file>, private, served by short-lived links.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('hostel-notices', 'hostel-notices', false, 5242880,
        array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "hostel-notices: members read"
  on storage.objects for select to authenticated
  using (bucket_id = 'hostel-notices' and (storage.foldername(name))[1] in
         (select h::text from private.user_hostel_ids() as h));
create policy "hostel-notices: owners upload"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'hostel-notices' and (storage.foldername(name))[1] in
              (select h::text from private.user_owned_hostel_ids() as h));
create policy "hostel-notices: owners delete"
  on storage.objects for delete to authenticated
  using (bucket_id = 'hostel-notices' and (storage.foldername(name))[1] in
         (select h::text from private.user_owned_hostel_ids() as h));

-- ---------------------------------------------------------------------------
-- Personal links
-- ---------------------------------------------------------------------------
create table public.resident_links (
  id uuid primary key default gen_random_uuid(),
  hostel_id uuid not null references public.hostels (id) on delete cascade,
  resident_id uuid not null,
  -- Kept as issued so the hostel can share it again; members only.
  token text not null unique,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,

  constraint resident_links_resident_fkey foreign key (hostel_id, resident_id)
    references public.residents (hostel_id, id) on delete cascade,
  constraint resident_links_token_format check (token ~ '^[0-9a-f]{48}$')
);

create unique index resident_links_one_live
  on public.resident_links (resident_id) where revoked_at is null;

alter table public.resident_links enable row level security;
revoke all on public.resident_links from authenticated, anon;
grant select on public.resident_links to authenticated;
create policy "resident links: members read"
  on public.resident_links for select to authenticated
  using (hostel_id in (select private.user_hostel_ids()));

-- The resident's live link, made on first use. With p_regenerate a new one
-- replaces it. Owners and staff: a lost phone should not wait for the owner.
create or replace function public.resident_link(p_resident_id uuid, p_regenerate boolean default false)
returns text
language sql
security invoker
set search_path = ''
as $$
  select private.make_resident_link(p_resident_id, p_regenerate);
$$;

create or replace function private.make_resident_link(p_resident_id uuid, p_regenerate boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  hostel uuid;
  current_token text;
begin
  select r.hostel_id into hostel from public.residents r
   where r.id = p_resident_id and r.erased_at is null
     and r.hostel_id in (select private.user_hostel_ids());
  if hostel is null then
    raise exception 'You do not have permission to do that' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('resident_link:' || p_resident_id::text, 0));
  if p_regenerate then
    update public.resident_links set revoked_at = now()
     where resident_id = p_resident_id and revoked_at is null;
  end if;
  select l.token into current_token from public.resident_links l
   where l.resident_id = p_resident_id and l.revoked_at is null;
  if current_token is null then
    current_token := encode(extensions.gen_random_bytes(24), 'hex');
    insert into public.resident_links (hostel_id, resident_id, token)
    values (hostel, p_resident_id, current_token);
  end if;
  return current_token;
end;
$$;

-- Who a link belongs to and the bed they hold today. No row for a replaced
-- link, a resident who has left, been blocked or erased, or a hostel that
-- is not active.
create or replace function private.resident_by_link(p_token text)
returns table (
  hostel_id uuid,
  hostel_name text,
  reporting boolean,
  resident_id uuid,
  full_name text,
  room_id uuid,
  room_number text,
  bed_label text,
  since date
)
language sql
stable
security definer
set search_path = ''
as $$
  select h.id, h.name::text, h.resident_complaints_enabled, r.id, r.full_name::text,
         rm.id, rm.room_number::text, b.bed_label::text, a.start_date
    from public.resident_links l
    join public.hostels h on h.id = l.hostel_id and h.status = 'active'
    join public.residents r on r.id = l.resident_id
     and r.status in ('active', 'notice') and r.erased_at is null
    join public.allocations a on a.resident_id = r.id
     and a.start_date <= private.today_ist()
     and (a.end_date is null or a.end_date >= private.today_ist())
    join public.rooms rm on rm.id = a.room_id
    join public.beds b on b.id = a.bed_id
   where l.token = p_token and l.revoked_at is null
   limit 1;
$$;

-- ---------------------------------------------------------------------------
-- Questions
-- ---------------------------------------------------------------------------
-- Something to answer rather than fix, so it goes to no worker and has no
-- repair target.
create table public.resident_queries (
  id uuid primary key default gen_random_uuid(),
  hostel_id uuid not null references public.hostels (id) on delete cascade,
  resident_id uuid not null,
  -- The room when it was asked; the resident may move later.
  room_id uuid,
  question text not null,
  answer text,
  answered_by_name text,
  answered_at timestamptz,
  created_at timestamptz not null default now(),

  constraint resident_queries_resident_fkey foreign key (hostel_id, resident_id)
    references public.residents (hostel_id, id) on delete cascade,
  constraint resident_queries_room_fkey foreign key (hostel_id, room_id)
    references public.rooms (hostel_id, id) on delete set null (room_id),
  constraint resident_queries_question_length check (char_length(btrim(question)) between 5 and 1000),
  constraint resident_queries_answer_length check (char_length(btrim(answer)) between 1 and 2000),
  constraint resident_queries_answered check ((answer is null) = (answered_at is null))
);

comment on table public.resident_queries is
  'Questions residents ask from their own page, and the hostel''s answers.';

create index resident_queries_hostel_idx on public.resident_queries (hostel_id, created_at desc);
create index resident_queries_resident_idx on public.resident_queries (resident_id, created_at desc);

-- Who answered, and when, is recorded by the database, not the app.
create or replace function private.resident_queries_stamp_answer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.answer is distinct from old.answer then
    new.answered_at := case when new.answer is null then null else now() end;
    new.answered_by_name := case when new.answer is null then null else private.actor_name() end;
  end if;
  return new;
end;
$$;

create trigger resident_queries_stamp_answer
  before update on public.resident_queries
  for each row execute function private.resident_queries_stamp_answer();

alter table public.resident_queries enable row level security;
revoke all on public.resident_queries from authenticated, anon;
grant select on public.resident_queries to authenticated;
grant update (answer) on public.resident_queries to authenticated;
create policy "resident queries: members read"
  on public.resident_queries for select to authenticated
  using (hostel_id in (select private.user_hostel_ids()));
create policy "resident queries: members answer"
  on public.resident_queries for update to authenticated
  using (hostel_id in (select private.user_hostel_ids()))
  with check (hostel_id in (select private.user_hostel_ids()));

-- ---------------------------------------------------------------------------
-- Complaints from the personal link
-- ---------------------------------------------------------------------------
-- Set for complaints raised from the resident's own page. They see progress
-- there, so no SMS is queued for them.
alter table public.complaints add column via_link boolean not null default false;

-- Raises and routes a complaint for a resident the caller has verified.
create or replace function private.create_resident_complaint(
  p_hostel_id uuid,
  p_room_id uuid,
  p_resident_id uuid,
  p_category_id uuid,
  p_description text,
  p_via_link boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor text;
  category text;
  complaint uuid;
begin
  if char_length(btrim(coalesce(p_description, ''))) not between 5 and 1000 then
    raise exception 'Describe the problem in a few words'
      using errcode = 'P0001', hint = 'complaint_description';
  end if;
  -- At most 5 a resident a day, however they are raised. The lock makes
  -- requests sent at once count each other.
  perform pg_advisory_xact_lock(hashtextextended('resident_complaints:' || p_resident_id::text, 0));
  if (select count(*) from public.complaints c
       where c.resident_id = p_resident_id and c.source = 'resident'
         and c.created_at > now() - interval '1 day') >= 5 then
    raise exception 'You have reported several problems today. Ask the hostel about anything else.'
      using errcode = 'P0001', hint = 'resident_complaint_limit';
  end if;
  select c.name into category from public.complaint_categories c
   where c.id = p_category_id and c.hostel_id = p_hostel_id and c.active;
  if category is null then
    raise exception 'Choose what the problem is about' using errcode = 'P0001', hint = 'complaint_category';
  end if;
  actor := (select r.full_name || ' (resident)' from public.residents r where r.id = p_resident_id);
  perform set_config('complaints.actor', actor, true);

  complaint := private.raise_complaint(
    p_hostel_id, p_category_id,
    left(category || ': ' || regexp_replace(btrim(p_description), '\s+', ' ', 'g'), 120),
    btrim(p_description), 'normal', p_room_id, null, null, p_resident_id, false, 'complaint'
  );
  update public.complaints
     set source = 'resident', raised_by_name = actor, via_link = p_via_link
   where id = complaint;
  return complaint;
end;
$$;

-- As before, now sharing the rules above with the personal link.
create or replace function private.resident_raise_complaint(
  p_session text,
  p_category_id uuid,
  p_description text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.resident_sessions := private.resident_session(p_session);
  resident_phone text;
  complaint uuid;
  complaint_number integer;
  status_token text;
begin
  if s.token_hash is null then
    raise exception 'Your session has ended. Scan the code again.'
      using errcode = 'P0001', hint = 'resident_session';
  end if;
  complaint := private.create_resident_complaint(
    s.hostel_id, s.room_id, s.resident_id, p_category_id, p_description, false);
  select c.number into complaint_number from public.complaints c where c.id = complaint;
  select r.phone into resident_phone from public.residents r where r.id = s.resident_id;

  status_token := private.resident_status_token(s.hostel_id, s.resident_id);
  insert into public.sms_outbox (hostel_id, to_phone, kind, variables, preview, dedupe_key)
  values (s.hostel_id, resident_phone, 'complaint_update',
          array[complaint_number::text,
                left((select h.name from public.hostels h where h.id = s.hostel_id), 30),
                'received', status_token],
          'Complaint #' || complaint_number || ': received',
          'complaint_update:' || complaint || ':received');
  return jsonb_build_object('id', complaint, 'number', complaint_number, 'status_token', status_token,
                            'phone', resident_phone);
end;
$$;

-- As before, but quiet for complaints raised from the personal link.
create or replace function private.complaint_events_notify_resident()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  step text;
  token text;
begin
  step := case
    when new.kind = 'assigned' then 'assigned'
    when new.kind = 'status' and new.to_status in ('in_progress', 'resolved') then new.to_status
  end;
  if step is null then
    return null;
  end if;
  select cm.id, cm.number, cm.hostel_id, cm.resident_id, cm.source, cm.via_link, r.phone,
         h.name as hostel_name
    into c
    from public.complaints cm
    join public.residents r on r.id = cm.resident_id
    join public.hostels h on h.id = cm.hostel_id
   where cm.id = new.complaint_id;
  if c.id is null or c.source <> 'resident' or c.via_link or c.phone is null then
    return null;
  end if;
  token := private.resident_status_token(c.hostel_id, c.resident_id);
  insert into public.sms_outbox (hostel_id, to_phone, kind, variables, preview, dedupe_key)
  values (
    c.hostel_id, c.phone, 'complaint_update',
    array[c.number::text, left(c.hostel_name, 30),
          case step when 'assigned' then 'someone is assigned'
                    when 'in_progress' then 'work has started'
                    else 'marked fixed, please confirm' end,
          token],
    'Complaint #' || c.number || ': ' || step,
    'complaint_update:' || c.id || ':' || step || ':' || new.id
  )
  on conflict (dedupe_key) where dedupe_key is not null do nothing;
  return null;
end;
$$;

-- A resident's own complaints from the last 90 days, newest first, with the
-- steps they care about. Workers appear by trade, not by name.
create or replace function private.resident_complaints(p_hostel_id uuid, p_resident_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'number', c.number, 'category', cat.name, 'description', c.description,
    'status', c.status, 'created_at', c.created_at, 'resolved_at', c.resolved_at,
    'closed_at', c.closed_at, 'confirmed_at', c.resident_confirmed_at,
    'rating', c.resident_rating,
    'worker', case when c.worker_id is null then null
                   else initcap(replace(cat.trade, '_', ' ')) end,
    'steps', coalesce((
      select jsonb_agg(jsonb_build_object('at', e.created_at, 'kind', e.kind, 'to', e.to_status)
                       order by e.id)
        from public.complaint_events e
       where e.complaint_id = c.id
         and (e.kind in ('created', 'assigned', 'confirmed')
              or (e.kind = 'status' and e.to_status in ('in_progress', 'on_hold', 'resolved',
                                                        'closed', 'reopened')))
    ), '[]'::jsonb)
  ) order by c.created_at desc), '[]'::jsonb)
    from public.complaints c
    join public.complaint_categories cat on cat.id = c.category_id
   where c.resident_id = p_resident_id and c.hostel_id = p_hostel_id
     and c.source = 'resident' and c.created_at > now() - interval '90 days';
$$;

create or replace function private.resident_status(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  t public.resident_status_tokens := private.resident_by_status_token(p_token);
begin
  if t.token is null then
    return null;
  end if;
  return jsonb_build_object(
    'resident_name', (select split_part(r.full_name, ' ', 1) from public.residents r where r.id = t.resident_id),
    'hostel_name', (select h.name from public.hostels h where h.id = t.hostel_id),
    'complaints', private.resident_complaints(t.hostel_id, t.resident_id)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- The home page
-- ---------------------------------------------------------------------------
-- Everything the page shows, or null for a link that does not work.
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

-- The resident behind a link, or the error every action below gives.
create or replace function private.require_resident_link(p_token text, p_reporting boolean)
returns table (hostel_id uuid, resident_id uuid, room_id uuid)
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
    raise exception 'This link no longer works' using errcode = 'P0001', hint = 'resident_link';
  end if;
  if p_reporting and not me.reporting then
    raise exception 'Reporting is turned off' using errcode = 'P0001', hint = 'resident_reporting_off';
  end if;
  return query select me.hostel_id, me.resident_id, me.room_id;
end;
$$;

create or replace function private.resident_home_complain(
  p_token text,
  p_category_id uuid,
  p_description text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me record;
  complaint uuid;
begin
  select * into me from private.require_resident_link(p_token, true);
  complaint := private.create_resident_complaint(
    me.hostel_id, me.room_id, me.resident_id, p_category_id, p_description, true);
  return (select jsonb_build_object('id', c.id, 'number', c.number, 'hostel_id', c.hostel_id)
            from public.complaints c where c.id = complaint);
end;
$$;

create or replace function private.resident_home_attach(p_token text, p_complaint_id uuid, p_path text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me record;
begin
  select * into me from private.require_resident_link(p_token, true);
  if not exists (
    select 1 from public.complaints c
     where c.id = p_complaint_id and c.resident_id = me.resident_id and c.source = 'resident'
  ) then
    raise exception 'Not found' using errcode = 'P0001', hint = 'resident_link';
  end if;
  perform set_config('complaints.actor',
    (select r.full_name || ' (resident)' from public.residents r where r.id = me.resident_id), true);
  return private.add_complaint_attachment(p_complaint_id, p_path, 'photo', 'resident', null);
end;
$$;

-- Confirms or reopens a fix by the same rules as the SMS status link.
create or replace function private.resident_home_respond(
  p_token text,
  p_complaint_id uuid,
  p_fixed boolean,
  p_rating integer,
  p_comment text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me record;
begin
  select * into me from private.require_resident_link(p_token, false);
  perform private.resident_respond(
    private.resident_status_token(me.hostel_id, me.resident_id),
    p_complaint_id, p_fixed, p_rating, p_comment);
end;
$$;

create or replace function private.resident_home_ask(p_token text, p_question text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me record;
  query_id uuid;
begin
  select * into me from private.require_resident_link(p_token, true);
  if char_length(btrim(coalesce(p_question, ''))) not between 5 and 1000 then
    raise exception 'Write your question in a few words'
      using errcode = 'P0001', hint = 'query_question';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('resident_queries:' || me.resident_id::text, 0));
  if (select count(*) from public.resident_queries q
       where q.resident_id = me.resident_id and q.created_at > now() - interval '1 day') >= 10 then
    raise exception 'You have asked several questions today'
      using errcode = 'P0001', hint = 'resident_query_limit';
  end if;
  insert into public.resident_queries (hostel_id, resident_id, room_id, question)
  values (me.hostel_id, me.resident_id, me.room_id, btrim(p_question))
  returning id into query_id;
  return query_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Erasure
-- ---------------------------------------------------------------------------
-- Erasing a resident removes their links and what they asked.
create or replace function private.residents_erase_home()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.resident_links where resident_id = new.id;
  delete from public.resident_queries where resident_id = new.id;
  return null;
end;
$$;

create trigger residents_erase_home
  after update of erased_at on public.residents
  for each row when (old.erased_at is null and new.erased_at is not null)
  execute function private.residents_erase_home();

-- ---------------------------------------------------------------------------
-- Export
-- ---------------------------------------------------------------------------
-- As before, with notices and residents' questions.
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
    'workers', coalesce((select jsonb_agg(to_jsonb(w)) from public.workers w
                          join public.worker_hostels wh on wh.worker_id = w.id and wh.hostel_id = p_hostel_id), '[]'),
    'vendor_payouts', coalesce((select jsonb_agg(to_jsonb(t)) from public.vendor_payouts t where t.hostel_id = p_hostel_id), '[]')
  ) into result;

  perform private.record_data_request('export', p_hostel_id, null, null);
  return result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Read-only mode
-- ---------------------------------------------------------------------------
-- Deletes are left out for links and questions: users cannot delete them,
-- and erasure must still work while an account is read-only.
create trigger hostel_notices_require_account_can_write
  before insert or update or delete on public.hostel_notices
  for each row execute function private.require_account_can_write();
create trigger resident_links_require_account_can_write
  before insert or update on public.resident_links
  for each row execute function private.require_account_can_write();
create trigger resident_queries_require_account_can_write
  before insert or update on public.resident_queries
  for each row execute function private.require_account_can_write();

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
revoke all on function private.make_resident_link(uuid, boolean),
  private.resident_by_link(text), private.resident_queries_stamp_answer(),
  private.create_resident_complaint(uuid, uuid, uuid, uuid, text, boolean),
  private.resident_complaints(uuid, uuid), private.resident_home(text),
  private.require_resident_link(text, boolean),
  private.resident_home_complain(text, uuid, text),
  private.resident_home_attach(text, uuid, text),
  private.resident_home_respond(text, uuid, boolean, integer, text),
  private.resident_home_ask(text, text), private.residents_erase_home() from public;
grant execute on function private.make_resident_link(uuid, boolean) to authenticated;
grant execute on function private.resident_home(text),
  private.resident_home_complain(text, uuid, text),
  private.resident_home_attach(text, uuid, text),
  private.resident_home_respond(text, uuid, boolean, integer, text),
  private.resident_home_ask(text, text) to service_role;

revoke execute on function public.resident_link(uuid, boolean) from public, anon;
grant execute on function public.resident_link(uuid, boolean) to authenticated;

-- Server-side wrappers for the resident's page: service role only.
create or replace function public.resident_home(p_token text)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select private.resident_home(p_token); $$;
create or replace function public.resident_home_complain(p_token text, p_category_id uuid, p_description text)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.resident_home_complain(p_token, p_category_id, p_description); $$;
create or replace function public.resident_home_attach(p_token text, p_complaint_id uuid, p_path text)
returns uuid language sql security invoker set search_path = ''
as $$ select private.resident_home_attach(p_token, p_complaint_id, p_path); $$;
create or replace function public.resident_home_respond(
  p_token text, p_complaint_id uuid, p_fixed boolean, p_rating integer, p_comment text)
returns void language sql security invoker set search_path = ''
as $$ select private.resident_home_respond(p_token, p_complaint_id, p_fixed, p_rating, p_comment); $$;
create or replace function public.resident_home_ask(p_token text, p_question text)
returns uuid language sql security invoker set search_path = ''
as $$ select private.resident_home_ask(p_token, p_question); $$;

revoke execute on function public.resident_home(text),
  public.resident_home_complain(text, uuid, text), public.resident_home_attach(text, uuid, text),
  public.resident_home_respond(text, uuid, boolean, integer, text),
  public.resident_home_ask(text, text) from public, anon, authenticated;
grant execute on function public.resident_home(text),
  public.resident_home_complain(text, uuid, text), public.resident_home_attach(text, uuid, text),
  public.resident_home_respond(text, uuid, boolean, integer, text),
  public.resident_home_ask(text, text) to service_role;

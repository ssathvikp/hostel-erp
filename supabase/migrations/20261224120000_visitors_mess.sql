-- EP-12: the visitor register, the weekly menu with meal head counts, and
-- the night roll call.

set check_function_bodies = off;

-- Who holds a bed on a day. Runs as the caller, so RLS decides the hostel.
create or replace function private.residents_on(p_hostel_id uuid, p_day date)
returns table (resident_id uuid, full_name text, room_number text, bed_label text)
language sql
stable
set search_path = ''
as $$
  select r.id, r.full_name, rm.room_number, b.bed_label
    from public.allocations a
    join public.residents r on r.id = a.resident_id
    join public.rooms rm on rm.id = a.room_id
    join public.beds b on b.id = a.bed_id
   where a.hostel_id = p_hostel_id
     and a.start_date <= p_day and (a.end_date is null or a.end_date >= p_day);
$$;

-- ---------------------------------------------------------------------------
-- Visitors
-- ---------------------------------------------------------------------------
create table public.visitors (
  id uuid primary key default gen_random_uuid(),
  hostel_id uuid not null references public.hostels (id) on delete cascade,
  full_name text not null,
  phone text not null,
  -- Whom they came to see; null for a delivery, a parent asking about beds...
  resident_id uuid,
  purpose text not null,
  vehicle_number text,
  note text,
  came_at timestamptz not null default now(),
  left_at timestamptz,
  recorded_by uuid default auth.uid() references public.profiles (id) on delete set null,
  recorded_by_name text,

  constraint visitors_resident_fkey foreign key (hostel_id, resident_id)
    references public.residents (hostel_id, id) on delete cascade,
  constraint visitors_name_length check (char_length(btrim(full_name)) between 1 and 120),
  constraint visitors_phone_format check (phone ~ '^[6-9][0-9]{9}$'),
  constraint visitors_purpose_valid check (purpose in ('family', 'friend', 'enquiry', 'delivery', 'work', 'other')),
  constraint visitors_vehicle_length check (char_length(btrim(vehicle_number)) between 1 and 20),
  constraint visitors_note_length check (char_length(btrim(note)) between 1 and 300),
  constraint visitors_left_after_came check (left_at >= came_at)
);

create index visitors_hostel_came_idx on public.visitors (hostel_id, came_at desc);
create index visitors_inside_idx on public.visitors (hostel_id, came_at) where left_at is null;
create index visitors_resident_idx on public.visitors (resident_id) where resident_id is not null;

create or replace function private.visitors_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.recorded_by_name := (select p.full_name from public.profiles p where p.id = new.recorded_by);
    return new;
  end if;
  -- The time out is when it was recorded, once.
  if old.left_at is not null then
    new.left_at := old.left_at;
  elsif new.left_at is not null then
    new.left_at := now();
  end if;
  return new;
end;
$$;

create trigger visitors_guard
  before insert or update on public.visitors
  for each row execute function private.visitors_guard();
create trigger visitors_require_account_can_write
  before insert or update or delete on public.visitors
  for each row execute function private.require_account_can_write();

alter table public.visitors enable row level security;
revoke all on public.visitors from anon, authenticated;
grant select on public.visitors to authenticated;
grant insert (hostel_id, full_name, phone, resident_id, purpose, vehicle_number, note)
  on public.visitors to authenticated;
grant update (left_at) on public.visitors to authenticated;
create policy "visitors: members read"
  on public.visitors for select to authenticated
  using (hostel_id in (select private.user_hostel_ids()));
create policy "visitors: members sign in"
  on public.visitors for insert to authenticated
  with check (hostel_id in (select private.user_hostel_ids()));
create policy "visitors: members sign out"
  on public.visitors for update to authenticated
  using (hostel_id in (select private.user_hostel_ids()))
  with check (hostel_id in (select private.user_hostel_ids()));

-- ---------------------------------------------------------------------------
-- Weekly menu
-- ---------------------------------------------------------------------------
-- A meal is served on the weekdays it has a menu for.
create table public.meal_menus (
  hostel_id uuid not null references public.hostels (id) on delete cascade,
  -- ISO weekday: 1 is Monday.
  weekday integer not null,
  meal text not null,
  items text not null,
  updated_at timestamptz not null default now(),

  primary key (hostel_id, weekday, meal),
  constraint meal_menus_weekday_range check (weekday between 1 and 7),
  constraint meal_menus_meal_valid check (meal in ('breakfast', 'lunch', 'snacks', 'dinner')),
  constraint meal_menus_items_length check (char_length(btrim(items)) between 1 and 300)
);

create trigger meal_menus_set_updated_at
  before update on public.meal_menus
  for each row execute function private.set_updated_at();
create trigger meal_menus_require_account_can_write
  before insert or update or delete on public.meal_menus
  for each row execute function private.require_account_can_write();

alter table public.meal_menus enable row level security;
revoke all on public.meal_menus from anon, authenticated;
grant select on public.meal_menus to authenticated;
create policy "meal menus: members read"
  on public.meal_menus for select to authenticated
  using (hostel_id in (select private.user_hostel_ids()));

-- Replaces the whole week in one step.
create or replace function private.save_meal_menu(p_hostel_id uuid, p_items jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_hostel_member(p_hostel_id);
  delete from public.meal_menus m
   where m.hostel_id = p_hostel_id
     and not exists (select 1 from jsonb_array_elements(p_items) e
                      where (e ->> 'weekday')::integer = m.weekday and e ->> 'meal' = m.meal);
  insert into public.meal_menus (hostel_id, weekday, meal, items)
  select p_hostel_id, (e ->> 'weekday')::integer, e ->> 'meal', btrim(e ->> 'items')
    from jsonb_array_elements(p_items) e
  on conflict (hostel_id, weekday, meal) do update set items = excluded.items;
end;
$$;

create or replace function public.save_meal_menu(p_hostel_id uuid, p_items jsonb)
returns void
language sql
set search_path = ''
as $$ select private.save_meal_menu(p_hostel_id, p_items); $$;

-- ---------------------------------------------------------------------------
-- Who is eating
-- ---------------------------------------------------------------------------
-- Everyone with a bed is expected unless they said otherwise. A row exists
-- only when something is known: skipping (said beforehand), ate or missed.
create table public.meal_attendance (
  hostel_id uuid not null references public.hostels (id) on delete cascade,
  resident_id uuid not null,
  meal_date date not null,
  meal text not null,
  status text not null,
  marked_at timestamptz not null default now(),

  primary key (resident_id, meal_date, meal),
  constraint meal_attendance_resident_fkey foreign key (hostel_id, resident_id)
    references public.residents (hostel_id, id) on delete cascade,
  constraint meal_attendance_meal_valid check (meal in ('breakfast', 'lunch', 'snacks', 'dinner')),
  constraint meal_attendance_status_valid check (status in ('skipping', 'ate', 'missed'))
);

create index meal_attendance_day_idx on public.meal_attendance (hostel_id, meal_date, meal);
create trigger meal_attendance_require_account_can_write
  before insert or update or delete on public.meal_attendance
  for each row execute function private.require_account_can_write();

alter table public.meal_attendance enable row level security;
revoke all on public.meal_attendance from anon, authenticated;
grant select on public.meal_attendance to authenticated;
create policy "meal attendance: members read"
  on public.meal_attendance for select to authenticated
  using (hostel_id in (select private.user_hostel_ids()));

-- Head counts for one day, one row per meal on that day's menu.
create or replace function public.meal_counts(p_hostel_id uuid, p_day date)
returns table (meal text, items text, expected integer, skipping integer, ate integer, missed integer)
language sql
stable
set search_path = ''
as $$
  select m.meal, m.items,
         (count(*) filter (where r.resident_id is not null and a.status is distinct from 'skipping'))::integer,
         (count(*) filter (where a.status = 'skipping'))::integer,
         (count(*) filter (where a.status = 'ate'))::integer,
         (count(*) filter (where a.status = 'missed'))::integer
    from public.meal_menus m
    left join private.residents_on(p_hostel_id, p_day) r on true
    left join public.meal_attendance a
      on a.resident_id = r.resident_id and a.meal_date = p_day and a.meal = m.meal
   where m.hostel_id = p_hostel_id and m.weekday = extract(isodow from p_day)::integer
   group by m.meal, m.items
   order by array_position(array['breakfast', 'lunch', 'snacks', 'dinner'], m.meal);
$$;

-- Everyone with a bed that day, and what is known about one meal.
create or replace function public.meal_sheet(p_hostel_id uuid, p_day date, p_meal text)
returns table (resident_id uuid, full_name text, room_number text, bed_label text, status text)
language sql
stable
set search_path = ''
as $$
  select r.resident_id, r.full_name, r.room_number, r.bed_label, a.status
    from private.residents_on(p_hostel_id, p_day) r
    left join public.meal_attendance a
      on a.resident_id = r.resident_id and a.meal_date = p_day and a.meal = p_meal
   order by lpad(r.room_number, 20, '0'), r.bed_label;
$$;

-- Saves the sheet: those named ate, and the rest missed it, except the ones
-- who had said they would skip.
create or replace function private.mark_meal(p_hostel_id uuid, p_day date, p_meal text, p_ate uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  eaten integer;
begin
  perform private.require_hostel_member(p_hostel_id);
  if p_day is null or p_day > private.today_ist() then
    raise exception 'This meal has not been served yet' using errcode = 'P0001', hint = 'meal_future';
  end if;
  insert into public.meal_attendance (hostel_id, resident_id, meal_date, meal, status)
  select p_hostel_id, r.resident_id, p_day, p_meal,
         case when r.resident_id = any (coalesce(p_ate, '{}')) then 'ate' else 'missed' end
    from private.residents_on(p_hostel_id, p_day) r
  on conflict (resident_id, meal_date, meal) do update
     set status = excluded.status, marked_at = now()
   where excluded.status = 'ate' or public.meal_attendance.status <> 'skipping';
  select count(*) into eaten from public.meal_attendance a
   where a.hostel_id = p_hostel_id and a.meal_date = p_day and a.meal = p_meal and a.status = 'ate';
  return eaten;
end;
$$;

create or replace function public.mark_meal(p_hostel_id uuid, p_day date, p_meal text, p_ate uuid[])
returns integer
language sql
set search_path = ''
as $$ select private.mark_meal(p_hostel_id, p_day, p_meal, p_ate); $$;

-- From the resident's own page: skip a meal from tomorrow up to two weeks
-- ahead, or change their mind. Today's food is already being cooked.
create or replace function private.resident_home_meal(
  p_token text, p_day date, p_meal text, p_skip boolean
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
  if p_day is null or p_day <= private.today_ist() or p_day > private.today_ist() + 14
     or not exists (select 1 from public.meal_menus m
                     where m.hostel_id = me.hostel_id and m.meal = p_meal
                       and m.weekday = extract(isodow from p_day)::integer) then
    raise exception 'This meal cannot be changed' using errcode = 'P0001', hint = 'meal_closed';
  end if;
  if p_skip then
    insert into public.meal_attendance (hostel_id, resident_id, meal_date, meal, status)
    values (me.hostel_id, me.resident_id, p_day, p_meal, 'skipping')
    on conflict (resident_id, meal_date, meal) do nothing;
  else
    delete from public.meal_attendance
     where resident_id = me.resident_id and meal_date = p_day and meal = p_meal and status = 'skipping';
  end if;
end;
$$;

create or replace function public.resident_home_meal(
  p_token text, p_day date, p_meal text, p_skip boolean
)
returns void
language sql
set search_path = ''
as $$ select private.resident_home_meal(p_token, p_day, p_meal, p_skip); $$;

-- ---------------------------------------------------------------------------
-- Night roll call
-- ---------------------------------------------------------------------------
create table public.night_attendance (
  hostel_id uuid not null references public.hostels (id) on delete cascade,
  resident_id uuid not null,
  night date not null,
  status text not null,
  marked_by_name text,
  marked_at timestamptz not null default now(),

  primary key (resident_id, night),
  constraint night_attendance_resident_fkey foreign key (hostel_id, resident_id)
    references public.residents (hostel_id, id) on delete cascade,
  constraint night_attendance_status_valid check (status in ('present', 'absent', 'leave'))
);

create index night_attendance_night_idx on public.night_attendance (hostel_id, night);
create trigger night_attendance_require_account_can_write
  before insert or update or delete on public.night_attendance
  for each row execute function private.require_account_can_write();

alter table public.night_attendance enable row level security;
revoke all on public.night_attendance from anon, authenticated;
grant select on public.night_attendance to authenticated;
create policy "night attendance: members read"
  on public.night_attendance for select to authenticated
  using (hostel_id in (select private.user_hostel_ids()));

create or replace function public.night_sheet(p_hostel_id uuid, p_night date)
returns table (resident_id uuid, full_name text, room_number text, bed_label text, status text)
language sql
stable
set search_path = ''
as $$
  select r.resident_id, r.full_name, r.room_number, r.bed_label, a.status
    from private.residents_on(p_hostel_id, p_night) r
    left join public.night_attendance a on a.resident_id = r.resident_id and a.night = p_night
   order by lpad(r.room_number, 20, '0'), r.bed_label;
$$;

-- p_marks is {"<resident id>": "present" | "absent" | "leave"}.
create or replace function private.mark_night(p_hostel_id uuid, p_night date, p_marks jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  marked integer;
begin
  perform private.require_hostel_member(p_hostel_id);
  if p_night is null or p_night > private.today_ist() then
    raise exception 'That night has not come yet' using errcode = 'P0001', hint = 'night_future';
  end if;
  insert into public.night_attendance (hostel_id, resident_id, night, status, marked_by_name)
  select p_hostel_id, r.resident_id, p_night, p_marks ->> r.resident_id::text, private.actor_name()
    from private.residents_on(p_hostel_id, p_night) r
   where p_marks ? r.resident_id::text
  on conflict (resident_id, night) do update
     set status = excluded.status, marked_by_name = excluded.marked_by_name, marked_at = now();
  get diagnostics marked = row_count;
  return marked;
end;
$$;

create or replace function public.mark_night(p_hostel_id uuid, p_night date, p_marks jsonb)
returns integer
language sql
set search_path = ''
as $$ select private.mark_night(p_hostel_id, p_night, p_marks); $$;

revoke execute on function private.residents_on(uuid, date), private.visitors_guard(),
  private.save_meal_menu(uuid, jsonb), private.mark_meal(uuid, date, text, uuid[]),
  private.resident_home_meal(text, date, text, boolean), private.mark_night(uuid, date, jsonb)
  from public;
revoke execute on function public.save_meal_menu(uuid, jsonb), public.meal_counts(uuid, date),
  public.meal_sheet(uuid, date, text), public.mark_meal(uuid, date, text, uuid[]),
  public.night_sheet(uuid, date), public.mark_night(uuid, date, jsonb) from public, anon;
revoke execute on function public.resident_home_meal(text, date, text, boolean)
  from public, anon, authenticated;
grant execute on function private.residents_on(uuid, date), private.save_meal_menu(uuid, jsonb),
  private.mark_meal(uuid, date, text, uuid[]), private.mark_night(uuid, date, jsonb)
  to authenticated;
grant execute on function private.resident_home_meal(text, date, text, boolean),
  public.resident_home_meal(text, date, text, boolean) to service_role;

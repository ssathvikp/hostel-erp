-- Two gaps in resident erasure (E10-T10).
--
-- 1. A resident who reported from the room QR code or their own page is
--    named on the complaint ("Kiran Rao (resident)"), in its history and on
--    their photos. Erasure left those names. It now replaces them with
--    "Erased resident" and clears their written feedback on a fix; the
--    rating stays, as it says nothing about who they are. What they wrote
--    to describe a fault stays, as before (docs/data-protection.md).
--
-- 2. Erased residents refused every update, including the one Postgres
--    makes when an account named in status_changed_by or created_by is
--    deleted (on delete set null). That account could then not be deleted.
--    Clearing those two columns is now allowed; nothing else is.

set check_function_bodies = off;

-- ---------------------------------------------------------------------------
-- 1. Names on complaints
-- ---------------------------------------------------------------------------
-- Complaint history is immutable, and every tenant table refuses writes in
-- read-only mode. Erasure must get past both, so the scrub below marks the
-- transaction with the resident it is erasing, and each guard lets through
-- exactly that resident's rows. Clients cannot set this: they reach the
-- database only through PostgREST, which exposes no way to call set_config.
create or replace function private.erasing_resident()
returns uuid
language sql
stable
set search_path = ''
as $$
  select nullif(current_setting('erasure.resident', true), '')::uuid;
$$;

create or replace function private.scrub_erased_resident(p_resident_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  erased constant text := 'Erased resident';
begin
  perform set_config('erasure.resident', p_resident_id::text, true);

  -- The resident's own complaints carry the name they were raised under, so
  -- history and photos can be matched to it even for residents erased
  -- before this migration.
  update public.complaint_events e
     set actor_name = erased,
         -- Their confirmation note repeats their feedback; keep only the rating.
         note = case when e.kind = 'confirmed' then substring(e.note from '^[1-5] out of 5')
                     else e.note end
    from public.complaints c
   where c.id = e.complaint_id and c.resident_id = p_resident_id and c.source = 'resident'
     and e.actor_name = c.raised_by_name;

  update public.complaint_attachments a
     set uploaded_by_name = erased
    from public.complaints c
   where c.id = a.complaint_id and c.resident_id = p_resident_id and c.source = 'resident'
     and a.source = 'resident' and a.uploaded_by_name = c.raised_by_name;

  update public.complaints c
     set raised_by_name = erased, resident_feedback = null
   where c.resident_id = p_resident_id and c.source = 'resident'
     and (c.raised_by_name is distinct from erased or c.resident_feedback is not null);

  perform set_config('erasure.resident', '', true);
end;
$$;

create or replace function private.residents_erase_complaints()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.scrub_erased_resident(new.id);
  return null;
end;
$$;

create trigger residents_erase_complaints
  after update of erased_at on public.residents
  for each row when (old.erased_at is null and new.erased_at is not null)
  execute function private.residents_erase_complaints();

-- As before, except the erasure of the complaint's resident may rename the
-- actor and shorten the note; every other column stays as it was.
create or replace function private.complaint_events_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
     and private.erasing_resident() is not null
     and (to_jsonb(new) - 'actor_name' - 'note') = (to_jsonb(old) - 'actor_name' - 'note')
     and exists (select 1 from public.complaints c
                  where c.id = old.complaint_id and c.resident_id = private.erasing_resident()) then
    return new;
  end if;
  -- Deleting a complaint's hostel cascades; nothing else may change history.
  if tg_op = 'UPDATE' or pg_trigger_depth() <= 1 then
    raise exception 'Complaint history cannot be changed'
      using errcode = 'P0001', hint = 'history_immutable';
  end if;
  return old;
end;
$$;

-- As before, plus the scrub above, which must work while the account is
-- read-only, as erasure itself does.
create or replace function private.require_account_can_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  row_data jsonb;
  owner uuid;
  erasing uuid;
begin
  if coalesce((select auth.jwt() ->> 'role'), '') <> 'authenticated' then
    return case tg_op when 'DELETE' then old else new end;
  end if;

  row_data := case tg_op when 'DELETE' then to_jsonb(old) else to_jsonb(new) end;

  if tg_table_name = 'residents' and tg_op = 'UPDATE' then
    if (to_jsonb(old) ->> 'erased_at') is null and (row_data ->> 'erased_at') is not null then
      return new;
    end if;
  end if;

  erasing := private.erasing_resident();
  if erasing is not null and tg_op = 'UPDATE' then
    if tg_table_name = 'complaints' and (row_data ->> 'resident_id')::uuid = erasing then
      return new;
    end if;
    if tg_table_name in ('complaint_events', 'complaint_attachments') and exists (
      select 1 from public.complaints c
       where c.id = (row_data ->> 'complaint_id')::uuid and c.resident_id = erasing
    ) then
      return new;
    end if;
  end if;

  if tg_table_name in ('hostels', 'workers') then
    owner := (row_data ->> 'owner_id')::uuid;
  elsif tg_table_name = 'worker_unavailability' then
    owner := (select w.owner_id from public.workers w where w.id = (row_data ->> 'worker_id')::uuid);
  else
    owner := private.owner_of_hostel((row_data ->> 'hostel_id')::uuid);
  end if;

  if owner is not null and not private.account_can_write(owner) then
    perform private.raise_read_only();
  end if;
  return case tg_op when 'DELETE' then old else new end;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Deleting an account named on an erased resident
-- ---------------------------------------------------------------------------
create or replace function private.residents_guard_erased()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if old.erased_at is not null then
    -- The only change allowed: an account it names was deleted.
    if new.status_changed_by is null and new.created_by is null
       and (to_jsonb(new) - 'status_changed_by' - 'created_by')
         = (to_jsonb(old) - 'status_changed_by' - 'created_by') then
      return new;
    end if;
    raise exception 'This resident has been erased' using errcode = 'P0001', hint = 'resident_erased';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
-- erasing_resident() stays callable: the history guard runs it for every
-- caller, and it only reads this transaction's own setting.
revoke all on function private.scrub_erased_resident(uuid),
  private.residents_erase_complaints() from public;

-- ---------------------------------------------------------------------------
-- Residents erased before this migration
-- ---------------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in select id from public.residents where erased_at is not null loop
    perform private.scrub_erased_resident(r.id);
  end loop;
end;
$$;

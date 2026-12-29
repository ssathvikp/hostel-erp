-- Erasing a resident also takes their name and numbers out of complaints that
-- mention them. People type names into complaints ("Ravi's fan is broken"),
-- and nothing in the app could change that text afterwards. The owner picks
-- which complaints mean this person: another resident may share the name.

-- Complaints the erasure in progress may change: the resident's own, and
-- those the owner picked. Set only inside erase_resident's transaction.
create function private.erasing_complaint(p_complaint_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.erasing_resident() is not null and (
    p_complaint_id::text = any (
      string_to_array(coalesce(current_setting('erasure.complaints', true), ''), ','))
    or exists (select 1 from public.complaints c
                where c.id = p_complaint_id and c.resident_id = private.erasing_resident()));
$$;

CREATE OR REPLACE FUNCTION private.require_account_can_write()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    if tg_table_name = 'complaints' and private.erasing_complaint((row_data ->> 'id')::uuid) then
      return new;
    end if;
    if tg_table_name in ('complaint_events', 'complaint_attachments')
       and private.erasing_complaint((row_data ->> 'complaint_id')::uuid) then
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
$function$;

CREATE OR REPLACE FUNCTION private.complaint_events_immutable()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'UPDATE'
     and private.erasing_resident() is not null
     and (to_jsonb(new) - 'actor_name' - 'note') = (to_jsonb(old) - 'actor_name' - 'note')
     and private.erasing_complaint(old.complaint_id) then
    return new;
  end if;
  -- Deleting a complaint's hostel cascades; nothing else may change history.
  if tg_op = 'UPDATE' or pg_trigger_depth() <= 1 then
    raise exception 'Complaint history cannot be changed'
      using errcode = 'P0001', hint = 'history_immutable';
  end if;
  return old;
end;
$function$;

create function private.remove_mentions(p_resident_id uuid, p_complaint_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  picked uuid[];
  mention text;
  gone constant text := '[removed]';
begin
  select array_agg(c.id) into picked
    from public.complaints c join public.residents r on r.hostel_id = c.hostel_id
   where r.id = p_resident_id and c.id = any (p_complaint_ids);
  -- Each part of the name and both numbers, as whole words.
  select '(?<![[:alnum:]])(' ||
         string_agg(regexp_replace(w.word, '([^[:alnum:][:space:]])', '\\\1', 'g'), '|') ||
         ')(?![[:alnum:]])' into mention
    from public.residents r
   cross join lateral (
     select word from regexp_split_to_table(r.full_name, '[[:space:]]+') word
      where char_length(word) >= 3
     union select r.phone where r.phone is not null
     union select r.alt_phone where r.alt_phone is not null
   ) w
   where r.id = p_resident_id;
  if picked is null or mention is null then
    return;
  end if;

  perform set_config('erasure.resident', p_resident_id::text, true);
  perform set_config('erasure.complaints', array_to_string(picked, ','), true);
  update public.complaints c
     set title = left(regexp_replace(c.title, mention, gone, 'gi'), 120),
         description = left(regexp_replace(c.description, mention, gone, 'gi'), 2000),
         resident_feedback = left(regexp_replace(c.resident_feedback, mention, gone, 'gi'), 500)
   where c.id = any (picked);
  update public.complaint_events e
     set note = left(regexp_replace(e.note, mention, gone, 'gi'), 2000)
   where e.complaint_id = any (picked) and e.note ~* mention;
  perform set_config('erasure.complaints', '', true);
  perform set_config('erasure.resident', '', true);
end;
$$;

drop function public.erase_resident(uuid, text);
drop function private.erase_resident(uuid, text);
CREATE OR REPLACE FUNCTION private.erase_resident(p_resident_id uuid, p_reason text, p_complaint_ids uuid[])
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r record;
  reason text := private.require_reason(p_reason);
begin
  select rs.id, rs.hostel_id, rs.status, rs.erased_at, rs.id_proof_path into r
    from public.residents rs where rs.id = p_resident_id for update;
  if r.erased_at is not null then
    raise exception 'This resident has already been erased' using errcode = 'P0001', hint = 'resident_erased';
  end if;
  if r.status <> 'vacated' or exists (
    select 1 from public.allocations a
     where a.resident_id = r.id and (a.end_date is null or a.end_date >= private.today_ist())
  ) then
    raise exception 'Only a resident who has left can be erased'
      using errcode = 'P0001', hint = 'resident_not_vacated';
  end if;

  perform private.remove_mentions(r.id, p_complaint_ids);

  -- The guard trigger lets this one update through: erased_at is still null.
  update public.residents
     set full_name = 'Erased resident',
         phone = null, alt_phone = null, email = null, gender = null, dob = null,
         id_proof_type = null, id_proof_last4 = null, id_proof_hash = null, id_proof_path = null,
         guardian_name = null, guardian_phone = null, permanent_address = null, notes = null,
         erased_at = now()
   where id = r.id;

  perform private.record_data_request('erasure', r.hostel_id, r.id, reason);
  return r.id_proof_path;
end;
$function$;

CREATE OR REPLACE FUNCTION public.erase_resident(p_resident_id uuid, p_reason text, p_complaint_ids uuid[] DEFAULT '{}'::uuid[])
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if not exists (
    select 1 from public.residents r
     where r.id = p_resident_id and r.hostel_id in (select private.user_owned_hostel_ids())
  ) then
    raise exception 'You do not have permission to do that' using errcode = '42501';
  end if;
  return private.erase_resident(p_resident_id, p_reason, p_complaint_ids);
end;
$function$;

revoke all on function private.remove_mentions(uuid, uuid[]), private.erasing_complaint(uuid)
  from public, anon, authenticated, service_role;
-- The history guard runs as whoever makes the change.
grant execute on function private.erasing_complaint(uuid) to authenticated, service_role;
revoke all on function private.erase_resident(uuid, text, uuid[]), public.erase_resident(uuid, text, uuid[])
  from public, anon;
grant execute on function private.erase_resident(uuid, text, uuid[]) to authenticated;
grant execute on function public.erase_resident(uuid, text, uuid[]) to authenticated, service_role;

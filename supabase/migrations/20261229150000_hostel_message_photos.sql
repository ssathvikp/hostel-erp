-- The hostel can add a photo to a message it has just sent, as residents can.
-- Whoever may write in the conversation may add it; the audience in the path
-- decides who can open it, so it must match the conversation's.
create function private.message_photo(p_message_id uuid, p_path text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.resident_thread_messages m set photo_path = p_path
    from public.resident_threads t
   where m.id = p_message_id and t.id = m.thread_id
     and ((t.audience = 'office' and t.hostel_id in (select private.user_hostel_ids()))
          or (t.audience = 'owner' and t.hostel_id in (select private.user_owned_hostel_ids())))
     and m.sender = 'hostel' and m.sender_name = private.actor_name() and m.photo_path is null
     and m.created_at > now() - interval '10 minutes'
     and p_path like t.hostel_id::text || '/' || t.audience || '/' || p_message_id::text || '/%';
  if not found then
    raise exception 'That conversation could not be found'
      using errcode = 'P0001', hint = 'thread_missing';
  end if;
end;
$$;
create function public.message_photo(p_message_id uuid, p_path text)
returns void language sql security invoker set search_path = ''
as $$ select private.message_photo(p_message_id, p_path); $$;
revoke all on function private.message_photo(uuid, text), public.message_photo(uuid, text)
  from public, anon, service_role;
grant execute on function private.message_photo(uuid, text), public.message_photo(uuid, text)
  to authenticated;

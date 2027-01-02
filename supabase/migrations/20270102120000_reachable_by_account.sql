-- A resident can open their page by signing in, without ever having had the
-- private link. Only with a password chosen and sign-in not turned off.
create or replace function private.resident_has_page(p_resident_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.resident_links l
                  where l.resident_id = p_resident_id and l.revoked_at is null)
      or exists (select 1 from private.resident_accounts a
                  where a.resident_id = p_resident_id
                    and a.password_hash is not null and a.turned_off_at is null);
$$;

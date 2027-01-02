-- Run on a NEW Supabase project, after its migrations and before data.sql
-- (docs/launch.md). Migrations add a few starting rows, which would clash with
-- the same rows in the backup, so this empties the tables. It refuses to run
-- on a project that already has people in it.
do $$
declare
  v_tables text;
begin
  if exists (select 1 from auth.users) then
    raise exception 'This project already has accounts in it. Restore only into a new, empty project.';
  end if;
  select string_agg(format('%I.%I', schemaname, tablename), ', ')
    into v_tables
    from pg_tables
   where schemaname = 'public';
  execute 'truncate ' || v_tables || ' cascade';
  -- The project is empty, so there are no files for this to orphan.
  perform set_config('storage.allow_delete_query', 'true', true);
  delete from storage.buckets;
end;
$$;

-- The residents "Bill the month" would still deal with for a month, by
-- the same rules as generate_invoices: they held a bed in it, have no issued
-- monthly invoice for it, and either it would cost them something or their
-- bed has no rate. Someone who stays free of charge is not counted.
-- Row-level security applies: a hostel that is not yours has none.
-- This is the one rule for it: the count and every fee status use it.

-- p_resident_ids limits it to some residents; null is everyone.
create function public.unbilled_resident_ids(
  p_hostel_id uuid,
  p_period_month date,
  p_resident_ids uuid[] default null
)
returns table (resident_id uuid)
language sql
stable
set search_path = ''
as $$
  with bounds as (
    select date_trunc('month', p_period_month)::date as month_start,
           (date_trunc('month', p_period_month) + interval '1 month - 1 day')::date as month_end
  ),
  waiting as (
    select a.resident_id, bd.month_start, bd.month_end,
           -- Rent is never 0, so only a discount can make a month free.
           -- Working out a whole month is slow, so it is done only for those.
           exists (
             select 1 from public.discounts d
              where d.resident_id = a.resident_id and d.from_month <= bd.month_start
                and (d.to_month is null or d.to_month >= bd.month_start)
           ) as maybe_free
      from public.allocations a
      cross join bounds bd
     where a.hostel_id = p_hostel_id
       and (p_resident_ids is null or a.resident_id = any (p_resident_ids))
       and a.start_date <= bd.month_end
       and (a.end_date is null or a.end_date >= bd.month_start)
       and not exists (
         select 1 from public.invoices i
          where i.resident_id = a.resident_id and i.period_month = bd.month_start
            and i.status = 'issued' and i.kind = 'monthly'
       )
     group by a.resident_id, bd.month_start, bd.month_end
  )
  select w.resident_id
    from waiting w
   where case
           when not w.maybe_free then true
           -- Null is a bed without a rate.
           else coalesce(private.resident_month_amount(p_hostel_id, w.resident_id, w.month_start), 1)
                + coalesce((
                    select sum(c.amount) from public.resident_charges c
                     where c.resident_id = w.resident_id and c.status = 'pending'
                       and c.charge_date <= w.month_end
                  ), 0) > 0
         end;
$$;

create function public.unbilled_residents(p_hostel_id uuid, p_period_month date)
returns integer
language sql
stable
set search_path = ''
as $$
  select count(*)::integer from public.unbilled_resident_ids(p_hostel_id, p_period_month);
$$;

revoke execute on function public.unbilled_resident_ids(uuid, date, uuid[]) from public, anon;
grant execute on function public.unbilled_resident_ids(uuid, date, uuid[])
  to authenticated, service_role;
revoke execute on function public.unbilled_residents(uuid, date) from public, anon;
grant execute on function public.unbilled_residents(uuid, date) to authenticated, service_role;

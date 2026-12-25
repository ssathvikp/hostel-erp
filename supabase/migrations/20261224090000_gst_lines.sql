-- GST on residents' invoices: a tax rate and SAC for rent and for each
-- charge, and the tax inside each line of an invoice.
--
-- Prices already include GST, as they do on the platform's own invoices, so
-- setting a rate never changes what a resident owes: the invoice shows how
-- much of the amount is tax. Lines are stamped when they are written, so a
-- later change of rate or GSTIN never rewrites an issued invoice.
--
-- Place of supply for accommodation is where the hostel stands, so the tax
-- is always CGST and SGST, never IGST.

set check_function_bodies = off;

alter table public.hostels
  add column rent_gst_rate_bps integer not null default 0,
  add column rent_sac_code text,
  add constraint hostels_rent_gst_rate_range check (rent_gst_rate_bps between 0 and 4000),
  add constraint hostels_rent_sac_format check (rent_sac_code ~ '^[0-9]{6}$');
grant update (rent_gst_rate_bps, rent_sac_code) on public.hostels to authenticated;

alter table public.fee_heads
  add column gst_rate_bps integer not null default 0,
  add column sac_code text,
  add constraint fee_heads_gst_rate_range check (gst_rate_bps between 0 and 4000),
  add constraint fee_heads_sac_format check (sac_code ~ '^[0-9]{6}$');
grant update (gst_rate_bps, sac_code) on public.fee_heads to authenticated;

alter table public.invoice_lines
  add column gst_rate_bps integer not null default 0,
  add column sac_code text,
  -- The part of amount that is tax; negative on a discount line.
  add column cgst integer not null default 0,
  add column sgst integer not null default 0,
  add constraint invoice_lines_gst_rate_range check (gst_rate_bps between 0 and 4000),
  add constraint invoice_lines_gst_within_amount check (abs(cgst + sgst) <= abs(amount));

comment on column public.invoice_lines.cgst is
  'Tax included in amount, fixed when the line was written. Zero without a GSTIN or a rate.';

create or replace function private.invoice_lines_stamp_gst()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  hostel record;
  head uuid := new.fee_head_id;
  split record;
begin
  select h.gstin, h.rent_gst_rate_bps, h.rent_sac_code into hostel
    from public.hostels h where h.id = new.hostel_id;
  if hostel.gstin is null then
    return new;
  end if;

  -- A discount lowers the value of what it is taken off.
  if head is null and new.discount_id is not null then
    head := (select d.fee_head_id from public.discounts d where d.id = new.discount_id);
  end if;

  if head is not null then
    select h.gst_rate_bps, h.sac_code into new.gst_rate_bps, new.sac_code
      from public.fee_heads h where h.id = head;
  elsif new.kind in ('rent', 'discount', 'late_fee') then
    -- A late fee is part of the value of the late supply, which is the rent.
    new.gst_rate_bps := hostel.rent_gst_rate_bps;
    new.sac_code := hostel.rent_sac_code;
  end if;

  if new.gst_rate_bps > 0 then
    select * into split from private.gst_split(abs(new.amount), new.gst_rate_bps, 'same', 'same');
    new.cgst := sign(new.amount) * split.cgst;
    new.sgst := sign(new.amount) * split.sgst;
  end if;
  return new;
end;
$$;

create trigger invoice_lines_stamp_gst
  before insert on public.invoice_lines
  for each row execute function private.invoice_lines_stamp_gst();

-- The month's tax for the accountant: one row per invoice, SAC and rate.
create or replace function private.gst_register_csv(p_hostel_id uuid, p_month date)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select 'Invoice,Date,Resident,SAC,GST rate (%),Taxable value (INR),CGST (INR),SGST (INR),Total (INR),Status' || E'\n'
    || coalesce(string_agg(
         concat_ws(',',
           private.csv_field(x.number), to_char(x.day, 'YYYY-MM-DD'), private.csv_field(x.resident),
           private.csv_field(x.sac_code), to_char(x.gst_rate_bps / 100.0, 'FM990.00'),
           private.csv_rupees(x.total - x.cgst - x.sgst), private.csv_rupees(x.cgst),
           private.csv_rupees(x.sgst), private.csv_rupees(x.total),
           private.csv_field(case x.status when 'void' then 'Void' else 'Issued' end)),
         E'\n' order by x.number, x.gst_rate_bps, x.sac_code) || E'\n', '')
    from (
      select i.number, (i.created_at at time zone 'Asia/Kolkata')::date as day,
             r.full_name as resident, l.sac_code, l.gst_rate_bps, i.status,
             sum(l.cgst)::bigint as cgst, sum(l.sgst)::bigint as sgst, sum(l.amount)::bigint as total
        from public.invoices i
        join public.invoice_lines l on l.invoice_id = i.id
        join public.residents r on r.id = i.resident_id
       where i.hostel_id = p_hostel_id and i.period_month = p_month
       group by i.id, r.full_name, l.sac_code, l.gst_rate_bps
    ) x;
$$;

create or replace function public.gst_register_csv(p_hostel_id uuid, p_month date)
returns text
language plpgsql
stable
set search_path = ''
as $$
begin
  perform private.require_hostel_member(p_hostel_id);
  if p_month is null then
    raise exception 'Choose a month' using errcode = 'P0001', hint = 'billing_month';
  end if;
  return private.gst_register_csv(p_hostel_id, date_trunc('month', p_month)::date);
end;
$$;

revoke execute on function private.gst_register_csv(uuid, date), private.invoice_lines_stamp_gst() from public;
revoke execute on function public.gst_register_csv(uuid, date) from public, anon;
grant execute on function private.gst_register_csv(uuid, date) to authenticated;
grant execute on function public.gst_register_csv(uuid, date) to authenticated;

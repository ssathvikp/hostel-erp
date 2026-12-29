-- Payments a resident can print from their own page, with the hostel's name
-- and address on them. Only money that has arrived: no void payments and no
-- cheques still waiting to clear.

create or replace function private.resident_home_receipts(p_token text)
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
    'resident_name', me.full_name,
    'room_number', me.room_number,
    'bed_label', me.bed_label,
    'since', me.since,
    'hostel', (
      select jsonb_build_object('name', h.name, 'address', h.address, 'city', h.city,
               'state', h.state, 'pincode', h.pincode, 'phone', h.phone,
               'email', h.email, 'gstin', h.gstin)
        from public.hostels h where h.id = me.hostel_id),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id, 'number', p.number, 'amount', p.amount, 'paid_at', p.paid_at,
               'mode', p.mode, 'reference', p.reference, 'invoice_number', i.number,
               'kind', i.kind, 'period_month', i.period_month)
             order by p.paid_at, p.created_at)
        from public.payments p
        join public.invoices i on i.id = p.invoice_id
       where i.hostel_id = me.hostel_id and i.resident_id = me.resident_id
         and p.voided_at is null
         and (p.mode <> 'cheque' or p.cleared_on is not null)
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.resident_home_receipts(p_token text)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select private.resident_home_receipts(p_token); $$;

revoke execute on function
  private.resident_home_receipts(text), public.resident_home_receipts(text)
  from public, anon, authenticated;
grant execute on function
  private.resident_home_receipts(text), public.resident_home_receipts(text)
  to service_role;

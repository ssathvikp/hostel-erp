-- Residents send a screenshot of a UPI payment, not its 12-digit reference.
-- A reference is still checked when there is one: claims sent before this
-- change keep theirs.

alter table public.upi_claims alter column reference drop not null;

CREATE OR REPLACE FUNCTION private.resident_home_claim(p_token text, p_amount integer, p_paid_on date, p_reference text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me record;
  account public.upi_accounts;
  allowed bigint;
  claim uuid;
begin
  -- Paying works even while complaints are turned off.
  select * into me from private.require_resident_link(p_token, false);
  select * into account from public.upi_accounts a where a.hostel_id = me.hostel_id and a.enabled;
  if account.hostel_id is null
     or not private.account_can_write(private.owner_of_hostel(me.hostel_id)) then
    raise exception 'The hostel is not taking UPI here' using errcode = 'P0001', hint = 'upi_off';
  end if;
  if p_reference !~ '^[0-9]{12}$' then
    raise exception 'A UPI reference is 12 digits' using errcode = 'P0001', hint = 'claim_reference';
  end if;
  if p_paid_on is null or p_paid_on > private.today_ist()
     or p_paid_on < private.today_ist() - 30 then
    raise exception 'Choose the day you paid' using errcode = 'P0001', hint = 'claim_date';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('upi_claims:' || me.resident_id::text, 0));
  if p_reference is not null then
    perform pg_advisory_xact_lock(
      hashtextextended('upi_reference:' || me.hostel_id::text || p_reference, 0));
  end if;

  -- Without a reference, the same amount for the same day sent again within
  -- minutes is a second tap, not a second payment.
  if (p_reference is not null and private.upi_reference_used(me.hostel_id, p_reference))
     or (p_reference is null and exists (
       select 1 from public.upi_claims c
        where c.resident_id = me.resident_id and c.status = 'waiting'
          and c.amount = p_amount and c.paid_on = p_paid_on
          and c.created_at > now() - interval '10 minutes')) then
    raise exception 'That payment is already recorded'
      using errcode = 'P0001', hint = 'claim_reference_used';
  end if;
  if (select count(*) from public.upi_claims c
       where c.resident_id = me.resident_id and c.created_at > now() - interval '1 day') >= 5 then
    raise exception 'Too many payments today' using errcode = 'P0001', hint = 'claim_limit';
  end if;
  allowed := private.resident_owed(me.resident_id) - private.claims_waiting(me.resident_id);
  if p_amount is null or p_amount < 100 or p_amount > allowed then
    raise exception 'The amount must be between 1 rupee and what is owed'
      using errcode = 'P0001', hint = 'claim_amount', detail = greatest(allowed, 0)::text;
  end if;

  insert into public.upi_claims (hostel_id, resident_id, amount, paid_on, reference, vpa)
  values (me.hostel_id, me.resident_id, p_amount, p_paid_on, p_reference, account.vpa)
  returning id into claim;
  return jsonb_build_object('id', claim, 'hostel_id', me.hostel_id);
end;
$function$;

CREATE OR REPLACE FUNCTION public.resident_home_claim(p_token text, p_amount integer, p_paid_on date, p_reference text DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$ select private.resident_home_claim(p_token, p_amount, p_paid_on, p_reference); $function$;

CREATE OR REPLACE FUNCTION private.confirm_upi_claim(p_claim_id uuid, p_amount integer, p_paid_on date, p_reference text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  claim public.upi_claims;
  target uuid;
  result jsonb;
begin
  select * into claim from public.upi_claims c where c.id = p_claim_id for update;
  -- The same answer for "not yours" and "not there".
  perform private.require_hostel_member(claim.hostel_id);
  if claim.status <> 'waiting' then
    raise exception 'Already decided' using errcode = 'P0001', hint = 'claim_decided';
  end if;
  -- A definer function passes the guards on payments made by signed-in
  -- users, so the date is checked here.
  if p_paid_on is null or p_paid_on > private.today_ist() then
    raise exception 'A payment date cannot be in the future'
      using errcode = 'P0001', hint = 'payment_future';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 100000000 then
    raise exception 'Enter an amount' using errcode = 'P0001', hint = 'payment_amount';
  end if;
  p_reference := coalesce(p_reference, claim.reference);
  if p_reference !~ '^[0-9]{12}$' then
    raise exception 'A UPI reference is 12 digits' using errcode = 'P0001', hint = 'claim_reference';
  end if;
  if p_reference is not null then
    perform pg_advisory_xact_lock(
      hashtextextended('upi_reference:' || claim.hostel_id::text || p_reference, 0));
    if private.upi_reference_used(claim.hostel_id, p_reference, claim.id) then
      raise exception 'That reference is already recorded'
        using errcode = 'P0001', hint = 'claim_reference_used';
    end if;
  end if;

  select b.id into target
    from public.invoice_balances b
   where b.hostel_id = claim.hostel_id and b.resident_id = claim.resident_id
     and b.status = 'issued' and b.balance - b.pending_cheques > 0
   order by b.due_date, b.created_at
   limit 1;
  if target is null then
    -- Paid some other way meanwhile. The money did arrive: keep it as credit.
    perform private.receive_credit(claim.resident_id, p_amount, p_paid_on, 'upi', p_reference,
                                   'Paid by UPI from the resident''s page');
    result := jsonb_build_object('payment_id', null, 'to_invoice', 0, 'extra', p_amount);
  else
    result := public.record_payment(target, p_amount, p_paid_on, 'upi', p_reference);
  end if;

  update public.upi_claims
     set status = 'confirmed', amount = p_amount, paid_on = p_paid_on, reference = p_reference,
         decided_at = now(), decided_by = auth.uid(), decided_by_name = private.actor_name(),
         payment_id = (result ->> 'payment_id')::uuid
   where id = claim.id;
  return result;
end;
$function$;

CREATE OR REPLACE FUNCTION public.confirm_upi_claim(p_claim_id uuid, p_amount integer, p_paid_on date, p_reference text DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$ select private.confirm_upi_claim(p_claim_id, p_amount, p_paid_on, p_reference); $function$;

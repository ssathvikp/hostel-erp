-- Registering a resident no longer asks for an ID proof. Details and copies
-- already stored stay until the resident is erased.

alter table public.residents
  drop constraint residents_complete_unless_erased,
  add constraint residents_complete_unless_erased check (
    erased_at is not null
    or (phone is not null and gender is not null and dob is not null
        and permanent_address is not null)
  ),
  -- All of an ID's details, or none of them.
  add constraint residents_id_proof_whole check (
    num_nonnulls(id_proof_type, id_proof_last4, id_proof_hash) in (0, 3)
  );

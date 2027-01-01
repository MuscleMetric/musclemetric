-- Only an already-provisioned workspace can have a self connection. Enforce
-- both directions, so the trainer cannot occupy another client's record and
-- another account can never receive the workspace owner's self record.
-- The existing admin-only invitation and recipient-only RPCs stay unchanged.
alter table public.coach_connections
  drop constraint coach_connections_client_id_check,
  drop constraint coach_connections_check,
  add constraint coach_connections_client_id_required check (client_id <> ''),
  add constraint coach_connections_self_identity
    check ((client_id = 'self') = (owner_id = recipient_id));

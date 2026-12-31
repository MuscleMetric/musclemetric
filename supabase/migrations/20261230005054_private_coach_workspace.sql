-- Provision one workspace per explicitly approved account from the SQL console.
-- Never infer access from a username, profile role or editable metadata.
create table public.coach_workspaces (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null default 0 check (revision >= 0),
  workspace jsonb not null default '{}'::jsonb check (jsonb_typeof(workspace) = 'object')
);
alter table public.coach_workspaces enable row level security;
revoke all on public.coach_workspaces from public, anon, authenticated;
grant select, update (workspace, revision) on public.coach_workspaces to authenticated;
create policy coach_read_own on public.coach_workspaces for select to authenticated
  using (owner_id = (select auth.uid()));
create policy coach_update_own on public.coach_workspaces for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

create table public.lidar_test_sessions (
  id bigint primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  algorithm text not null default 'baseline-v1',
  device text,
  waist_tape_cm double precision,
  hip_tape_cm double precision
);
create table public.lidar_test_scans (
  id bigint primary key,
  session_id bigint not null references public.lidar_test_sessions on delete cascade,
  recorded_at timestamptz not null,
  waist_cm double precision, hip_cm double precision,
  duration_seconds double precision, retries integer not null
);
create index lidar_test_scans_session on public.lidar_test_scans(session_id);
create table public.lidar_test_views (
  scan_id bigint references public.lidar_test_scans on delete cascade,
  pose text check (pose in ('front','left','back','right')),
  waist_m double precision, hip_m double precision,
  diagnostics jsonb not null,
  primary key(scan_id,pose)
);

do $$
declare t text; tester uuid;
begin
  -- Resolve the account once at provisioning. The deployed policies pin
  -- its UUID, so a subsequent username change cannot transfer access.
  -- An empty development database gets deny-all policies.
  tester := (select id from public.profiles where lower(username) = 'musclemetric');
  foreach t in array array['lidar_test_sessions','lidar_test_scans','lidar_test_views'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public, anon, authenticated',t);
    execute format('grant select, insert on public.%I to authenticated',t);
    execute format('create policy tester_only on public.%I for all to authenticated
      using ((select auth.uid()) = %L::uuid)
      with check ((select auth.uid()) = %L::uuid %s)', t,
      tester, tester,
      case when t='lidar_test_sessions' then 'and owner_id = (select auth.uid())' else '' end);
  end loop;
end $$;
grant delete, update(waist_tape_cm,hip_tape_cm) on public.lidar_test_sessions to authenticated;

create function public.sync_lidar_series(series bigint, model text, trials jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare item jsonb; sid bigint;
begin
  insert into public.lidar_test_sessions(id,device) values(series,model) on conflict do nothing;
  for item in select value from jsonb_array_elements(trials) loop
    sid := (item->>'time')::bigint;
    if jsonb_array_length(item->'views') is distinct from 4 then raise exception 'Expected four poses'; end if;
    insert into public.lidar_test_scans values(sid, series, to_timestamp(sid / 1000.0),
      (item->>'waist')::float8,(item->>'hip')::float8,
      (item#>>'{views,3,elapsedSeconds}')::float8,(item->>'retries')::integer)
      on conflict do nothing;
    if found then
      insert into public.lidar_test_views
      select sid, (array['front','left','back','right'])[n], (v->>'waist')::float8,
        (v->>'hip')::float8,v from jsonb_array_elements(item->'views') with ordinality as x(v,n);
    elsif not exists (select 1 from public.lidar_test_scans where id=sid and session_id=series) then
      raise exception 'Scan already belongs to another series';
    end if;
  end loop;
end $$;
revoke all on function public.sync_lidar_series(bigint,text,jsonb) from public,anon;
grant execute on function public.sync_lidar_series(bigint,text,jsonb) to authenticated;

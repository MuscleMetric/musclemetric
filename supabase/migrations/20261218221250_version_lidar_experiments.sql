create or replace function public.sync_lidar_series(series bigint, model text, trials jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  item jsonb;
  sid bigint;
  -- Legacy builds did not send an algorithm. Keep their existing series intact.
  mode text := coalesce(trials #>> '{0,views,0,algorithm}', 'baseline-v1');
begin
  if mode not in ('baseline-v1','breathing-v1','sections-v1','combined-v1') or
     jsonb_typeof(trials) is distinct from 'array' or jsonb_array_length(trials) = 0 then
    raise exception 'Invalid LiDAR experiment';
  end if;
  insert into public.lidar_test_sessions(id,device,algorithm) values(series,model,mode) on conflict do nothing;
  if not exists (select from public.lidar_test_sessions where id = series and algorithm = mode) then
    raise exception 'Cannot change the algorithm of a saved series';
  end if;
  for item in select value from jsonb_array_elements(trials) loop
    sid := (item->>'time')::bigint;
    if jsonb_array_length(item->'views') is distinct from 4 then raise exception 'Expected four poses'; end if;
    if exists (
      select from jsonb_array_elements(item->'views') as pose
      where jsonb_typeof(pose) <> 'object' or coalesce(pose->>'algorithm','baseline-v1') <> mode
    ) then raise exception 'Mixed algorithms in LiDAR series'; end if;
    insert into public.lidar_test_scans(id,session_id,recorded_at,waist_cm,hip_cm,duration_seconds,retries)
    values(sid, series, to_timestamp(sid / 1000.0),
      (item->>'waist')::float8,(item->>'hip')::float8,
      (item#>>'{views,3,elapsedSeconds}')::float8,(item->>'retries')::integer)
      on conflict do nothing;
    if found then
      insert into public.lidar_test_views(scan_id,pose,waist_m,hip_m,diagnostics)
      select sid, (array['front','left','back','right'])[n], (v->>'waist')::float8,
        (v->>'hip')::float8,v from jsonb_array_elements(item->'views') with ordinality as x(v,n);
    elsif not exists (select 1 from public.lidar_test_scans where id=sid and session_id=series) then
      raise exception 'Scan already belongs to another series';
    end if;
  end loop;
end $$;
revoke all on function public.sync_lidar_series(bigint,text,jsonb) from public,anon;
grant execute on function public.sync_lidar_series(bigint,text,jsonb) to authenticated;

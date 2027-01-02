-- Coach live performances -> Personal. Keep receipts after a personal deletion.
create schema coach_sync;
revoke all on schema coach_sync from public, anon, authenticated;
create table coach_sync.receipts (
  owner_id uuid references auth.users on delete cascade,
  client_id text, session_id text, recipient_id uuid not null references auth.users on delete cascade,
  history_id uuid not null unique, primary key(owner_id,client_id,session_id)
);
create table coach_sync.permissions (
  connection_id uuid primary key references public.coach_connections on delete cascade,
  accepted_at timestamptz not null, enabled_at timestamptz not null default now()
);
revoke all on all tables in schema coach_sync from public, anon, authenticated;

-- Summary sharing is independent of importing new live performances.
create function public.set_coach_history_import_v1(p_connection uuid,p_enabled boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare c public.coach_connections;
begin
  select * into strict c from public.coach_connections where id=p_connection
    and recipient_id=auth.uid() and owner_id<>recipient_id and status='active' for update;
  if p_enabled then
    insert into coach_sync.permissions(connection_id,accepted_at) values(c.id,c.accepted_at)
      on conflict(connection_id) do update set accepted_at=c.accepted_at,enabled_at=now()
      where permissions.accepted_at<>c.accepted_at;
  else
    delete from coach_sync.permissions where connection_id=c.id;
  end if;
  return coalesce(p_enabled,false);
end $$;
revoke all on function public.set_coach_history_import_v1(uuid,boolean) from public,anon;
grant execute on function public.set_coach_history_import_v1(uuid,boolean) to authenticated;

-- Existing permissive catalogue reads should not expose new custom names.
alter table public.exercises add column coach_imported boolean not null default false;
create policy coach_import_owner on public.exercises as restrictive for select
  using (not coach_imported or user_id=(select auth.uid()));

-- Same PR calculation as the personal save, scoped to history owner even
-- when the caller is the trainer. Never impersonate the recipient.
CREATE OR REPLACE FUNCTION coach_sync.process_prs(p_workout_history_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid;
  v_result jsonb := '[]'::jsonb;
begin
  select wh.user_id
    into v_user_id
  from public.workout_history wh
  where wh.id = p_workout_history_id;

  if v_user_id is null then
    raise exception 'Workout history not found';
  end if;

  with
  cardio_sets as (
    select
      wh.user_id,
      wh.completed_at,
      weh.exercise_id,
      wsh.id as workout_set_history_id,
      wsh.time_seconds::numeric as time_seconds,
      wsh.distance::numeric as distance
    from public.workout_history wh
    join public.workout_exercise_history weh
      on weh.workout_history_id = wh.id
    join public.workout_set_history wsh
      on wsh.workout_exercise_history_id = weh.id
    where wh.id = p_workout_history_id
      and wh.user_id = v_user_id
      and wsh.time_seconds is not null
      and wsh.time_seconds > 0
      and wsh.distance is not null
      and wsh.distance > 0
  ),

  metric_candidates as (
    select
      user_id,
      exercise_id,
      'longest_distance'::text as metric,
      null::numeric as benchmark_distance_km,
      distance as value,
      'average_pace'::text as calculation_method,
      p_workout_history_id as workout_history_id,
      workout_set_history_id,
      completed_at as achieved_at
    from cardio_sets

    union all

    select
      user_id,
      exercise_id,
      'best_pace'::text as metric,
      null::numeric as benchmark_distance_km,
      time_seconds / nullif(distance, 0) as value,
      'average_pace'::text as calculation_method,
      p_workout_history_id as workout_history_id,
      workout_set_history_id,
      completed_at as achieved_at
    from cardio_sets

    union all

    select
      cs.user_id,
      cs.exercise_id,
      b.metric,
      b.distance_km as benchmark_distance_km,
      (cs.time_seconds / nullif(cs.distance, 0)) * b.distance_km as value,
      'average_pace'::text as calculation_method,
      p_workout_history_id as workout_history_id,
      cs.workout_set_history_id,
      cs.completed_at as achieved_at
    from cardio_sets cs
    join (
      values
        ('fastest_1k'::text, 1::numeric),
        ('fastest_3k'::text, 3::numeric),
        ('fastest_5k'::text, 5::numeric),
        ('fastest_10k'::text, 10::numeric),
        ('fastest_15k'::text, 15::numeric),
        ('fastest_20k'::text, 20::numeric),
        ('fastest_half_marathon'::text, 21.0975::numeric),
        ('fastest_marathon'::text, 42.195::numeric)
    ) as b(metric, distance_km)
      on cs.distance >= b.distance_km
  ),

  best_candidate_per_metric as (
    select distinct on (exercise_id, metric)
      *
    from metric_candidates
    order by
      exercise_id,
      metric,
      case
        when metric = 'longest_distance' then value * -1
        else value
      end asc,
      workout_set_history_id asc
  ),

  new_prs as (
    select bc.*
    from best_candidate_per_metric bc
    where not exists (
      select 1
      from public.cardio_prs old
      where old.user_id = bc.user_id
        and old.exercise_id = bc.exercise_id
        and old.metric = bc.metric
        and old.achieved_at < bc.achieved_at
        and (
          (
            bc.metric = 'longest_distance'
            and old.value >= bc.value
          )
          or
          (
            bc.metric <> 'longest_distance'
            and old.value <= bc.value
          )
        )
    )
  ),

  inserted as (
    insert into public.cardio_prs (
      user_id,
      exercise_id,
      metric,
      benchmark_distance_km,
      value,
      calculation_method,
      workout_history_id,
      workout_set_history_id,
      achieved_at
    )
    select
      user_id,
      exercise_id,
      metric,
      benchmark_distance_km,
      case
        when metric = 'longest_distance' then round(value, 2)
        else round(value, 0)
      end as value,
      calculation_method,
      workout_history_id,
      workout_set_history_id,
      achieved_at
    from new_prs
    where not exists (
      select 1
      from public.cardio_prs existing
      where existing.user_id = new_prs.user_id
        and existing.exercise_id = new_prs.exercise_id
        and existing.metric = new_prs.metric
        and existing.workout_history_id = new_prs.workout_history_id
        and existing.workout_set_history_id = new_prs.workout_set_history_id
    )
    returning *
  )

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', inserted.id,
        'exercise_id', inserted.exercise_id,
        'metric', inserted.metric,
        'benchmark_distance_km', inserted.benchmark_distance_km,
        'value', inserted.value,
        'calculation_method', inserted.calculation_method,
        'workout_history_id', inserted.workout_history_id,
        'workout_set_history_id', inserted.workout_set_history_id,
        'achieved_at', inserted.achieved_at
      )
      order by inserted.created_at asc
    ),
    '[]'::jsonb
  )
  into v_result
  from inserted;

  return v_result;
end;
$function$
;

create function coach_sync.import_live(o uuid, client text, u uuid, a jsonb)
returns void language plpgsql set search_path='' as $$
declare
  h uuid:=gen_random_uuid(); w uuid; x uuid; eh uuid; e jsonb; s jsonb;
  title text; label text; kind public.exercise_type; idx int:=0; n int;
  completed timestamptz:=to_timestamp((a->>'completed')::double precision/1000);
  duration int:=(a#>>'{live,seconds}')::int; cardio boolean;
begin
  if nullif(a->>'id','') is null or a->>'historyId' is not null
    or completed is null or completed>now()+interval '15 minutes'
    or duration is null or duration<0 or not jsonb_path_exists(a,'$.live.exercises[*].sets[*] ? (@.done == true)')
    then return; end if;
  insert into coach_sync.receipts values(o,client,a->>'id',u,h) on conflict do nothing;
  if not found then return; end if;
  title:=coalesce(nullif(left(trim(a#>>'{plan,title}'),160),''),'Coach workout');
  insert into public.workouts(user_id,title,created_source,counts_toward_template_limit,archived_at)
    values(u,title,'system',false,completed) returning id into w;
  insert into public.workout_history(id,user_id,workout_id,completed_at,duration_seconds,client_save_id)
    values(h,u,w,completed,duration,h);
  for e in select value from jsonb_array_elements(a#>'{live,exercises}') loop
    if not jsonb_path_exists(e,'$.sets[*] ? (@.done == true)') then continue; end if;
    cardio:=jsonb_path_exists(e,'$.sets[*] ? (@.done == true && exists(@.cardio))');
    kind:=case when cardio then 'cardio' else 'strength' end;
    label:=coalesce(nullif(left(trim(e#>>'{target,name}'),160),''),'Coach exercise');
    select id into x from public.exercises
      where (is_public or user_id=u) and (type=kind or (not cardio and coalesce(type::text,'strength')<>'cardio'))
      and (id::text=e#>>'{target,catalogueId}' or lower(name)=lower(label))
      order by (id::text=e#>>'{target,catalogueId}') desc nulls last limit 1;
    if x is null then
      if exists(select 1 from public.exercises where lower(name)=lower(label)) then
        label:=label||' ('||left(md5(u::text||kind::text||lower(label)),10)||')';
        select id into x from public.exercises where user_id=u and lower(name)=lower(label);
      end if;
      if x is null then
        insert into public.exercises(name,type,user_id,is_public,equipment,coach_imported)
          values(label,kind,u,false,left(e#>>'{target,equipment}',100),true) returning id into x;
        insert into public.exercise_muscles(exercise_id,muscle_id,contribution)
          select x,id, floor(100.0/count(*) over())::int from public.muscles
          where (e#>'{target,muscles}') ? name;
      end if;
    end if;
    insert into public.workout_exercise_history(workout_history_id,exercise_id,order_index,is_dropset)
      values(h,x,idx,false) returning id into eh;
    idx:=idx+1; n:=0;
    for s in select value from jsonb_array_elements(e->'sets') where value->'done'='true'::jsonb loop
      n:=n+1;
      if cardio then
        insert into public.workout_set_history(workout_exercise_history_id,set_number,drop_index,time_seconds,distance)
        values(eh,n,0,nullif(coalesce(nullif(s#>>'{cardio,minutes}','')::int,0)*60+
          coalesce(nullif(s#>>'{cardio,seconds}','')::int,0),0),nullif(s#>>'{cardio,distance}','')::numeric);
      else
        insert into public.workout_set_history(workout_exercise_history_id,set_number,drop_index,reps,weight)
        values(eh,n,0,(s->>'reps')::int,nullif(s->>'weight','')::numeric);
      end if;
    end loop;
  end loop;
  if idx=0 then raise exception 'Empty performance'; end if;
  perform coach_sync.process_prs(h);
end $$;

create function coach_sync.sync_workspace(o uuid, doc jsonb) returns void
language plpgsql set search_path='' as $$
declare r record;
begin
  for r in
    select c.client_id, c.recipient_id, a.value as performance,
      coalesce(p.enabled_at,c.accepted_at) as since
    from public.coach_connections c
    left join coach_sync.permissions p on p.connection_id=c.id and p.accepted_at=c.accepted_at
    cross join lateral jsonb_array_elements(case when jsonb_typeof(doc->'clients')='array'
      then doc->'clients' else '[]' end) person
    cross join lateral jsonb_array_elements(case when jsonb_typeof(person->'sessions')='array'
      then person->'sessions' else '[]' end) a
    where c.owner_id=o and c.status='active' and person->>'id'=c.client_id
      and person->>'status'='Active' and (c.recipient_id=o or p.connection_id is not null)
      and jsonb_typeof(a.value->'completed')='number' and a.value ? 'live'
      and not exists(select from coach_sync.receipts t where t.owner_id=o
        and t.client_id=c.client_id and t.session_id=a.value->>'id')
    order by a.value->'completed' for share of c
  loop
    begin
      if (r.performance->>'completed')::numeric >= extract(epoch from r.since)*1000 then
        perform coach_sync.import_live(o,r.client_id,r.recipient_id,r.performance);
      end if;
    exception when others then
      -- Preserve the coach save. No receipt survives a failed import, so the next save retries.
      raise warning 'Coach import deferred: %',sqlstate;
    end;
  end loop;
end $$;

create function coach_sync.on_save() returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform coach_sync.sync_workspace(new.owner_id,new.workspace);
  return new;
end $$;
revoke all on all functions in schema coach_sync from public,anon,authenticated;
create trigger sync_coach_performances after insert or update of workspace on public.coach_workspaces
  for each row execute function coach_sync.on_save();

-- Backfill eligible self sessions only, including the original finish time.
do $$
declare w record;
begin
  for w in select cw.* from public.coach_workspaces cw join public.coach_connections c
    on c.owner_id=cw.owner_id and c.client_id='self' and c.status='active' loop
    perform coach_sync.sync_workspace(w.owner_id,w.workspace);
  end loop;
end $$;

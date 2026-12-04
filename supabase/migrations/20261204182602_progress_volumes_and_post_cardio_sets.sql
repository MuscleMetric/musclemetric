-- Preserve the established overview contract for older clients.
create or replace function public.get_progress_overview_v2()
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  overview jsonb := public.get_progress_overview();
  as_of timestamptz := (overview #>> '{meta,generated_at}')::timestamptz;
  tz text := coalesce(overview #>> '{meta,timezone}', 'UTC');
  result jsonb;
begin
  with sessions as (
    select wh.completed_at,
      sum(greatest(s.weight, 0) * greatest(s.reps, 0)) as kg,
      sum(greatest(s.distance, 0)) as km,
      sum(greatest(s.distance, 0)) filter (
        where e.name ~* '(run|jog|treadmill)' and e.name !~* '(walk|hike)'
      ) as running_km
    from public.workout_history wh
    join public.workout_exercise_history ex on ex.workout_history_id = wh.id
    join public.workout_set_history s on s.workout_exercise_history_id = ex.id
    left join public.exercises e on e.id = ex.exercise_id
    where wh.user_id = (select auth.uid()) and wh.completed_at <= as_of
      and wh.completed_at >= (date_trunc('month', as_of at time zone tz) - interval '5 months') at time zone tz
    group by wh.id, wh.completed_at
  ), monthly as (
    select to_char(completed_at at time zone tz, 'YYYY-MM') as key, sum(kg) as kg, sum(km) as km
    from sessions group by 1
  ), months as (
    select jsonb_agg(m || jsonb_build_object('volume_kg', coalesce(kg, 0),
      'distance_km', coalesce(km, 0)) order by idx) as items
    from jsonb_array_elements(overview #> '{consistency,months}') with ordinality as a(m, idx)
    left join monthly on key = m->>'key'
  ), periods as (
    select jsonb_build_object(
      'running_km_30d', coalesce(sum(running_km) filter (where completed_at >= as_of - interval '30 days'), 0),
      'running_km_prev_30d', coalesce(sum(running_km) filter (where completed_at >= as_of - interval '60 days'
        and completed_at < as_of - interval '30 days'), 0)
    ) as extra from sessions
  )
  select jsonb_set(jsonb_set(overview, '{consistency,months}', coalesce(items, '[]'::jsonb)),
    '{momentum}', (overview->'momentum') || extra) into result from months, periods;
  return result;
end;
$$;
revoke all on function public.get_progress_overview_v2() from public, anon;
grant execute on function public.get_progress_overview_v2() to authenticated;

CREATE OR REPLACE FUNCTION public.get_post_workout_details(p_post_id uuid)
 RETURNS TABLE(workout_history_id uuid, workout_title text, completed_at timestamp with time zone, duration_seconds integer, sets_count integer, volume_kg numeric, workout_image_key text, exercises jsonb)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_viewer uuid := auth.uid();
begin
  if v_viewer is null then
    raise exception 'auth_missing';
  end if;

  if p_post_id is null then
    raise exception 'post_id_required';
  end if;

  return query
  with target_post as (
    select
      p.id,
      p.user_id,
      p.workout_history_id,
      p.workout_snapshot
    from public.posts p
    where p.id = p_post_id
      and p.post_type = 'workout'
      and public.can_view_post(v_viewer, p.id)
    limit 1
  ),
  parsed as (
    select
      tp.user_id,
      tp.workout_history_id,
      tp.workout_snapshot,
      coalesce(tp.workout_snapshot ->> 'title', 'Workout') as workout_title,
      nullif(tp.workout_snapshot ->> 'completed_at', '')::timestamptz as completed_at,
      nullif(tp.workout_snapshot ->> 'duration_seconds', '')::integer as duration_seconds,
      nullif(tp.workout_snapshot ->> 'sets_count', '')::integer as sets_count,
      nullif(tp.workout_snapshot ->> 'volume_kg', '')::numeric as volume_kg,
      nullif(tp.workout_snapshot ->> 'workout_image_key', '') as workout_image_key
    from target_post tp
  )
  select
    p.workout_history_id,
    p.workout_title,
    p.completed_at,
    p.duration_seconds,
    p.sets_count,
    p.volume_kg,
    p.workout_image_key,
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'workout_exercise_history_id', concat(p_post_id::text, '_ex_', ex_idx),
          'exercise_id', ex_obj ->> 'exercise_id',
          'exercise_name', ex_obj ->> 'exercise_name',
          'order_index', ex_idx,
          'sets', coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'id', concat(p_post_id::text, '_ex_', ex_idx, '_set_', set_idx),
                'set_index', set_idx,
                'reps', case
                  when set_obj ? 'reps' then nullif(set_obj ->> 'reps', '')::numeric
                  else null
                end,
                'weight', case
                  when set_obj ? 'weight' then nullif(set_obj ->> 'weight', '')::numeric
                  else null
                end,
                'duration_seconds', actual.time_seconds,
                'distance_m', actual.distance * 1000,
                'is_done', true
              )
              order by set_idx
            )
            from jsonb_array_elements(coalesce(nullif(ex_obj -> 'sets', 'null'::jsonb), '[]'::jsonb))
              with ordinality as s(set_obj, set_idx)
            left join lateral (
              select h.time_seconds, h.distance
              from public.workout_set_history h
              where h.workout_exercise_history_id = matched.id
              order by h.set_number, h.drop_index nulls first, h.id
              limit 1 offset (set_idx - 1)
            ) actual on true
          ), '[]'::jsonb)
        )
        order by ex_idx
      )
      from jsonb_array_elements(coalesce(p.workout_snapshot -> 'exercises', '[]'::jsonb))
        with ordinality as e(ex_obj, ex_idx)
      left join lateral (
        select ex.id, ex.exercise_id
        from public.workout_history wh
        join public.workout_exercise_history ex on ex.workout_history_id = wh.id
        join public.exercises catalog on catalog.id = ex.exercise_id
        where wh.id = p.workout_history_id and wh.user_id = p.user_id
        order by ex.order_index, ex.id
        limit 1 offset (ex_idx - 1)
      ) matched on matched.exercise_id::text = ex_obj->>'exercise_id'
    ), '[]'::jsonb) as exercises
  from parsed p;
end;
$function$;

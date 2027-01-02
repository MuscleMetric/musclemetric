-- Home and Goals use the same best complete set per session. History records
-- the workout template, not a plan id, so qualify it through plan membership.
create function public.plan_goal_results(p_goal_id uuid)
returns table(session_id uuid, completed_at timestamptz, workout_id uuid,
              metrics jsonb, progress_pct numeric)
language sql stable security invoker set search_path = '' as $$
  with eligible as (
    select wh.id as history_id, wh.completed_at, wh.workout_id, s.id as set_id,
      jsonb_build_object('weight',s.weight,'reps',s.reps,
                         'distance',s.distance,'time',s.time_seconds) as actual,
      case when g.metrics = '[]'::jsonb
        then jsonb_build_array(replace(g.type::text,'exercise_',''))
        else g.metrics end as requested,
      g.*
    from public.goals g
    join public.profiles u on u.id = g.user_id and u.active_plan_id = g.plan_id
    join public.plans p on p.id = g.plan_id and p.user_id = u.id and not p.is_completed
    join public.workout_history wh on wh.user_id = u.id
      and wh.completed_at >= (p.start_date::timestamp at time zone u.timezone)
      and wh.completed_at < ((p.end_date + 1)::timestamp at time zone u.timezone)
    join public.workout_exercise_history h on h.workout_history_id = wh.id
      and h.exercise_id = g.exercise_id
    join public.workout_set_history s on s.workout_exercise_history_id = h.id
    where g.id = p_goal_id and g.user_id = auth.uid() and g.is_active
      and exists (select from public.plan_workouts pw where pw.plan_id = p.id
                  and pw.workout_id = wh.workout_id and not pw.is_archived)
  ), scored as (
    select e.*, score.pct
    from eligible e
    cross join lateral (
      select min(case
          when target = baseline then case when value >= target then 100 else 0 end
          else 100 * (value - baseline) / nullif(target - baseline,0)
        end) as pct
      from (
        select (e.actual->>metric)::numeric as value, coalesce(start_value,0)::numeric as baseline,
          coalesce(end_value,case when replace(e.type::text,'exercise_','') = metric
                                  then e.target_number end)::numeric as target
        from (values ('weight',e.start_weight,e.target_weight),
                     ('reps',e.start_reps,e.target_reps),
                     ('distance',e.start_distance,e.target_distance),
                     ('time',e.start_time_seconds,e.target_time_seconds)) m(metric,start_value,end_value)
        where e.requested ? metric
      ) parts
      having count(*) = jsonb_array_length(e.requested)
         and count(*) filter (where value > 0 and target > 0) = count(*)
    ) score
    where score.pct is not null
  )
  select distinct on (s.history_id) s.history_id, s.completed_at, s.workout_id,
    s.actual, greatest(0, least(120, floor(s.pct)))
  from scored s
  order by s.history_id, s.pct desc, s.set_id
$$;
revoke all on function public.plan_goal_results(uuid) from public, anon;
grant execute on function public.plan_goal_results(uuid) to authenticated;

-- Replace only the goals query in the existing Home RPC. Keep both overloads,
-- privileges and unrelated cards intact. Abort if the baseline has drifted.
do $migration$
declare
  definition text := pg_get_functiondef('public.get_home_summary(integer)'::regprocedure);
  first_pos int := strpos(definition, 'with g as (' || chr(10) || '  select' || chr(10) || '    g.id,');
  last_pos int := strpos(definition, 'into v_goals' || chr(10) || 'from items;');
begin
  if first_pos = 0 or last_pos <= first_pos
     or strpos(substr(definition,first_pos,last_pos-first_pos),'max(wsh.weight)') = 0 then
    raise exception 'Review get_home_summary before updating goal progress';
  end if;
  execute overlay(definition placing $query$
    with goals as (
      select g.id, e.name as title, g.goal_summary, g.metrics
      from public.goals g
      join public.exercises e on e.id = g.exercise_id
      join public.plans p on p.id = g.plan_id and p.user_id = v_user_id and not p.is_completed
      where g.user_id = v_user_id and g.plan_id = v_active_plan_id and g.is_active
      order by g.created_at desc, g.id limit 3
    ), items as (
      select g.*, coalesce((select max(r.progress_pct)
                            from public.plan_goal_results(g.id) r),0) as pct
      from goals g
    )
    select jsonb_build_object('type','plan_goals','items',coalesce(jsonb_agg(
      jsonb_build_object('id',id,'title',title,'progress_pct',least(100,pct),
                         'subtitle',coalesce(goal_summary,'Goal in progress'),'metrics',metrics)
      order by pct desc,id), '[]'::jsonb))
    $query$ from first_pos for last_pos - first_pos);
end
$migration$;

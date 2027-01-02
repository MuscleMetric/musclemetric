begin;
create extension if not exists pgtap with schema extensions;
select plan(9);
create function pg_temp.f(text) returns uuid language sql immutable as $$ select md5($1)::uuid $$;
insert into auth.users(id,email) select pg_temp.f(n),n||'@goal.test' from unnest(array['a','b']) n;
insert into public.profiles(id,name,email,timezone)
select pg_temp.f(n),n,n||'@goal.test','America/New_York' from unnest(array['a','b']) n;
insert into public.plans(id,user_id,title,start_date,end_date)
select pg_temp.f(n),pg_temp.f('a'),n,date '2025-03-08',date '2025-03-09' from unnest(array['plan','other']) n;
update public.profiles set active_plan_id=pg_temp.f('plan') where id=pg_temp.f('a');
insert into public.exercises(id,name,type,is_public) values(pg_temp.f('lift'),'Lift','strength',true);
insert into public.workouts(id,user_id,title)
select pg_temp.f(n),pg_temp.f('a'),n from unnest(array['workout','unrelated']) n;
insert into public.plan_workouts(plan_id,workout_id,title) values(pg_temp.f('plan'),pg_temp.f('workout'),'Upper');
insert into public.goals(id,user_id,plan_id,exercise_id,type,target_number,metrics,start_weight,target_weight,start_reps,target_reps)
select pg_temp.f(n||'goal'),pg_temp.f('a'),pg_temp.f(n),pg_temp.f('lift'),'exercise_weight',100,
       '["weight","reps"]',60,100,4,8 from unnest(array['plan','other']) n;
insert into public.workout_history(user_id,completed_at)
select pg_temp.f('a'),now()-n*interval '1 day' from generate_series(0,4) n;
insert into public.workout_history(id,user_id,workout_id,completed_at)
select pg_temp.f(n),pg_temp.f(u),pg_temp.f(w),t::timestamptz from (values
 ('before','a','workout','2025-03-08 04:59:59Z'),('after','a','workout','2025-03-10 04:00Z'),
 ('foreign','b','workout','2025-03-09 12:00Z'),('outside','a','unrelated','2025-03-09 12:00Z'),
 ('start','a','workout','2025-03-08 05:00Z'),('end','a','workout','2025-03-10 03:59:59Z')) v(n,u,w,t);
insert into public.workout_exercise_history(id,workout_history_id,exercise_id,order_index)
select pg_temp.f(n||'h'),pg_temp.f(n),pg_temp.f('lift'),0
from unnest(array['before','after','foreign','outside','start','end']) n;
insert into public.workout_set_history(workout_exercise_history_id,set_number,weight,reps)
select pg_temp.f(n||'h'),1,150,12 from unnest(array['before','after','foreign','outside']) n;
create function pg_temp.items() returns jsonb language sql as $$
  select card->'items' from jsonb_array_elements(public.get_home_summary(0)->'cards') card
  where card->>'type'='plan_goals'
$$;
select ok(not has_function_privilege('anon','public.plan_goal_results(uuid)','execute'),'anonymous denied');
set local role authenticated;
select set_config('request.jwt.claim.sub',pg_temp.f('a')::text,true);
select is(jsonb_array_length(pg_temp.items()),1,'only active plan');
select is(pg_temp.items()#>>'{0,progress_pct}','0','no credit outside owner, template or local window');
reset role;
insert into public.workout_set_history(workout_exercise_history_id,set_number,weight,reps) values
 (pg_temp.f('starth'),1,110,6),(pg_temp.f('starth'),2,70,12),(pg_temp.f('starth'),3,130,null);
set local role authenticated;
select is(pg_temp.items()#>>'{0,progress_pct}','50','limiting progress of one complete set');
select is((select metrics->>'reps' from public.plan_goal_results(pg_temp.f('plangoal'))),'6','graph returns the same set');
reset role;
insert into public.workout_set_history(workout_exercise_history_id,set_number,weight,reps,time_seconds)
values(pg_temp.f('endh'),1,100,8,75);
set local role authenticated;
select is(pg_temp.items()#>>'{0,progress_pct}','100','last second of local DST day counts');
select is((select count(*) from public.plan_goal_results(pg_temp.f('plangoal'))),2::bigint,'only two eligible sessions');
select set_config('request.jwt.claim.sub',pg_temp.f('b')::text,true);
select is((select count(*) from public.plan_goal_results(pg_temp.f('plangoal'))),0::bigint,'another account cannot inspect the goal');
reset role;
update public.goals set metrics='["time"]', start_time_seconds=90,target_time_seconds=60 where id=pg_temp.f('plangoal');
set local role authenticated;
select set_config('request.jwt.claim.sub',pg_temp.f('a')::text,true);
select is(pg_temp.items()#>>'{0,progress_pct}','50','faster time uses seconds and reversed direction');
select * from finish();
rollback;

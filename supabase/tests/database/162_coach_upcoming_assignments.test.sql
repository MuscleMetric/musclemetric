begin;
create extension if not exists pgtap with schema extensions;
select plan(2);

create function pg_temp.fixture_id(text) returns uuid language sql immutable
as $$ select md5('upcoming-' || $1)::uuid $$;
insert into auth.users(id,email)
select pg_temp.fixture_id(u), u || '@upcoming.test' from unnest(array['coach','recipient']) u;

-- Forty overdue assignments and one upcoming one.
insert into public.coach_workspaces(owner_id,workspace)
select pg_temp.fixture_id('coach'), jsonb_build_object('clients', jsonb_build_array(jsonb_build_object(
  'id','client-a','status','Active','sessions',
  (select jsonb_agg(jsonb_build_object('when',n,'plan',jsonb_build_object('title','Old ' || n)))
     from generate_series(1,40) n)
  || jsonb_build_array(jsonb_build_object(
       'when',(extract(epoch from now() + interval '2 days') * 1000)::bigint,
       'plan',jsonb_build_object('title','Next'))))));
insert into public.coach_connections(owner_id,client_id,recipient_id,status,accepted_at)
values (pg_temp.fixture_id('coach'),'client-a',pg_temp.fixture_id('recipient'),'active',now());

select set_config('request.jwt.claim.sub', pg_temp.fixture_id('recipient')::text, true);
select set_config('request.jwt.claims',
  json_build_object('sub', pg_temp.fixture_id('recipient'))::text, true);

select is(jsonb_array_length(public.my_coach_v1(pg_temp.fixture_id('recipient'))->'assignments'),
  6, 'five recent overdue plus the upcoming assignment');
select is(public.my_coach_v1(pg_temp.fixture_id('recipient'))->'assignments'->-1->>'title',
  'Next', 'the upcoming assignment is not crowded out');

select * from finish();
rollback;

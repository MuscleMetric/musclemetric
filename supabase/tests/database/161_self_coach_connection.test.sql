begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

create function pg_temp.fixture_id(text) returns uuid language sql immutable
as $$ select md5('self-coach-' || $1)::uuid $$;
create function pg_temp.tomorrow() returns bigint language sql stable
as $$ select (extract(epoch from now() + interval '1 day') * 1000)::bigint $$;

insert into auth.users(id,email)
select pg_temp.fixture_id(u), u || '@selfcoach.test' from unnest(array['owner','client']) u;
insert into public.profiles(id,name,username,email)
select pg_temp.fixture_id(u), u, 'qa' || u, u || '@selfcoach.test' from unnest(array['owner','client']) u;

create temp table initial_workspace as
select pg_temp.fixture_id('owner') as owner_id, 5 as revision,
  replace($json$
  {
    "version":2,
    "clients":[
      {"id":"self","status":"Active","notes":["Private note"],
       "sessions":[{"when":FUTURE,"plan":{"title":"Own workout","notes":"Private cues"}}]},
      {"id":"client-a","status":"Active","sessions":[{"when":FUTURE,"plan":{"title":"Client workout"}}]}
    ],
    "slots":[
      {"id":"one","client":"self","when":FUTURE,"minutes":45,"state":"Booked","service":"Own session","location":"Studio"},
      {"id":"two","client":"client-a","when":FUTURE,"minutes":30,"state":"Booked","service":"Client session","location":"Gym"}
    ]
  }$json$, 'FUTURE', pg_temp.tomorrow()::text)::jsonb as workspace;
insert into public.coach_workspaces(owner_id,revision,workspace)
select owner_id,revision,workspace from initial_workspace;

-- Check each invalid pairing before any uniqueness constraint can intervene.
select throws_ok($$insert into public.coach_connections(owner_id,client_id,recipient_id)
  values(pg_temp.fixture_id('owner'),'self',pg_temp.fixture_id('client'))$$,
  '23514',null,'a different recipient can never claim self');
select throws_ok($$insert into public.coach_connections(owner_id,client_id,recipient_id)
  values(pg_temp.fixture_id('owner'),'client-a',pg_temp.fixture_id('owner'))$$,
  '23514',null,'a coach cannot claim a different client profile');
select throws_ok($$insert into public.coach_connections(owner_id,client_id,recipient_id)
  values(pg_temp.fixture_id('owner'),'',pg_temp.fixture_id('client'))$$,
  '23514',null,'empty client IDs remain invalid');
select throws_ok($$insert into public.coach_connections(owner_id,client_id,recipient_id)
  values(pg_temp.fixture_id('client'),'self',pg_temp.fixture_id('client'))$$,
  '23503',null,'self still requires a provisioned workspace');

insert into public.coach_connections(id,owner_id,client_id,recipient_id) values
 (pg_temp.fixture_id('ordinary'),pg_temp.fixture_id('owner'),'client-a',pg_temp.fixture_id('client')),
 (pg_temp.fixture_id('first'),pg_temp.fixture_id('owner'),'self',pg_temp.fixture_id('owner'));

set local role authenticated;
select set_config('request.jwt.claim.sub',pg_temp.fixture_id('client')::text,true);
select is(public.my_coach_v1(auth.uid())->>'id',pg_temp.fixture_id('ordinary')::text,
  'ordinary client sees only their own invitation');
select throws_ok($$select public.respond_to_coach_v1(auth.uid(),pg_temp.fixture_id('first'),0,'accept',false,false,'connection')$$,
  '42501',null,'ordinary client cannot answer the self invitation');

select set_config('request.jwt.claim.sub',pg_temp.fixture_id('owner')::text,true);
select ok(public.my_coach_v1(auth.uid()) @> jsonb_build_object('id',pg_temp.fixture_id('first'),
  'status','pending','sharing','{"strength":false,"cardio":false,"history":"connection"}'::jsonb),
  'self requires a separate decision with sharing off');
select is(public.my_coach_v1(auth.uid())->'bookings','[]'::jsonb,'pending self cannot see bookings in My Coach');
select throws_ok($$select public.respond_to_coach_v1(auth.uid(),pg_temp.fixture_id('ordinary'),0,'accept',false,false,'connection')$$,
  '42501',null,'a self invitation does not let the owner accept for another client');
select public.respond_to_coach_v1(auth.uid(),pg_temp.fixture_id('first'),0,'decline',false,false,'connection');
select is(public.my_coach_v1(auth.uid()),null::jsonb,'declining self clears only the owner’s invitation');
reset role;

insert into public.coach_connections(id,owner_id,client_id,recipient_id)
values(pg_temp.fixture_id('second'),pg_temp.fixture_id('owner'),'self',pg_temp.fixture_id('owner'));
set local role authenticated;
select set_config('request.jwt.claim.sub',pg_temp.fixture_id('owner')::text,true);
select public.respond_to_coach_v1(auth.uid(),pg_temp.fixture_id('second'),0,'accept',false,false,'connection');
select is(public.my_coach_v1(auth.uid())->>'status','active','a fresh self invitation can be accepted');
select is(public.my_coach_v1(auth.uid())->'bookings',jsonb_build_array(jsonb_build_object(
  'when',pg_temp.tomorrow(),'minutes',45,'service','Own session','location','Studio','state','Booked')),
  'only the owner’s own booking appears in My Coach');
select is(public.my_coach_v1(auth.uid())->'assignments',jsonb_build_array(
  jsonb_build_object('when',pg_temp.tomorrow(),'title','Own workout')),
  'only the owner’s assigned workout appears in My Coach');
select ok(public.my_coach_v1(auth.uid())::text not like '%Private%','private notes remain outside Personal');
select public.respond_to_coach_v1(auth.uid(),pg_temp.fixture_id('second'),1,'disconnect',false,false,'connection');
select is(public.my_coach_v1(auth.uid()),null::jsonb,'disconnect clears self in Personal');
select is((select count(*) from public.coach_workspaces),1::bigint,'the owner retains Coach access');
select set_config('request.jwt.claim.sub',pg_temp.fixture_id('client')::text,true);
select ok(public.my_coach_v1(auth.uid()) @> jsonb_build_object('id',pg_temp.fixture_id('ordinary'),
  'status','pending','revision',0),'ordinary invitation remains pending and unchanged throughout');
reset role;

select ok((select w.workspace=i.workspace and w.revision=i.revision
  from public.coach_workspaces w join initial_workspace i using(owner_id)),
  'both client records, schedules and workspace revision are unchanged');
select * from finish();
rollback;

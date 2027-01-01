begin;
create extension if not exists pgtap with schema extensions;
select plan(58);

-- All identities and history exist only inside this transaction.
create function pg_temp.fixture_id(text) returns uuid language sql immutable
as $$ select md5('connection-' || $1)::uuid $$;
create function pg_temp.tomorrow() returns bigint language sql stable
as $$ select (extract(epoch from now() + interval '1 day') * 1000)::bigint $$;

insert into auth.users(id,email)
select pg_temp.fixture_id(u), u || '@connection.test' from unnest(array['coach','recipient','other']) u;
insert into public.profiles(id,name,username,email)
select pg_temp.fixture_id(u), u, 'qa' || u, u || '@connection.test' from unnest(array['coach','recipient','other']) u;

-- Compare the entire workspace and save revision after the connection lifecycle.
create temp table initial_workspace as
select pg_temp.fixture_id('coach') as owner_id, 7 as revision,
  replace($json$
  {
    "version":2, "clients":[
      {"id":"self","status":"Active","name":"Private trainer","sessions":[]},
      {"id":"client-a","status":"Active","name":"Client A","notes":["Private assessment"],
       "answers":["Private response"],"sessions":[
         {"id":"next","when":FUTURE,"plan":{"title":"Upper","notes":"Private detail"}},
         {"id":"done","when":1,"completed":2,"plan":{"title":"Private completed"}}
       ]},
      {"id":"client-b","status":"Active","name":"Private client","sessions":[]}
    ],
    "slots":[
      {"id":"visit","client":"client-a","when":FUTURE,"minutes":45,"state":"Booked",
       "service":"Coaching","location":"Studio","audit":["Private audit"]},
      {"id":"other","client":"client-b","when":FUTURE,"minutes":30,"state":"Booked","service":"Private visit"},
      {"id":"cancelled","client":"client-a","when":FUTURE,"minutes":30,"state":"Booked","cancelled":true,"service":"Private cancelled"}
    ]
  }$json$,'FUTURE',pg_temp.tomorrow()::text)::jsonb as workspace;
insert into public.coach_workspaces(owner_id,revision,workspace)
select owner_id,revision,workspace from initial_workspace;

insert into public.exercises(id,name,type,is_public) values
 (pg_temp.fixture_id('lift'),'Bench','strength',true),
 (pg_temp.fixture_id('legacy'),'Older lift',null,true),
 (pg_temp.fixture_id('run'),'Treadmill','cardio',true);
insert into public.workout_history(id,user_id,completed_at,notes)
select pg_temp.fixture_id(w), pg_temp.fixture_id(u), now() - days * interval '1 day', 'Private workout'
from (values ('mixed','recipient',3),('older','recipient',45),('oldest','recipient',150),('foreign','other',1)) x(w,u,days);
insert into public.workout_exercise_history(id,workout_history_id,exercise_id,order_index,notes)
select pg_temp.fixture_id(w || e), pg_temp.fixture_id(w), pg_temp.fixture_id(e), n, 'Private exercise'
from (values ('mixed','lift',0),('mixed','run',1),('older','legacy',0),('oldest','run',0),('foreign','lift',0)) x(w,e,n);
insert into public.workout_set_history(workout_exercise_history_id,set_number,reps,weight,distance,time_seconds,notes)
select pg_temp.fixture_id(e), n, reps, weight, km, seconds, 'Private set'
from (values ('mixedlift',1,8,50,null,null),('mixedlift',2,5,60,null,null),
             ('mixedrun',1,null,null,2.5,900),('olderlegacy',1,8,40,null,null),
             ('oldestrun',1,null,null,5,1800),('foreignlift',1,4,100,null,null)) x(e,n,reps,weight,km,seconds);

insert into public.coach_connections(id,owner_id,client_id,recipient_id)
values (pg_temp.fixture_id('invite'),pg_temp.fixture_id('coach'),'client-a',pg_temp.fixture_id('recipient'));

-- These helpers keep the caller's role and pass expected account IDs separately from the JWT.
create function pg_temp.personal() returns jsonb language sql
as $$ select public.my_coach_v1(pg_temp.fixture_id('recipient')) $$;
create function pg_temp.trainer() returns jsonb language sql
as $$ select public.coach_client_connection_v1(pg_temp.fixture_id('coach'),'client-a') $$;
create function pg_temp.respond(integer,text,boolean,boolean,text) returns void language sql
as $$ select public.respond_to_coach_v1(pg_temp.fixture_id('recipient'),pg_temp.fixture_id('invite'),$1,$2,$3,$4,$5) $$;
create function pg_temp.sign_in(text) returns void language sql
as $$ select set_config('request.jwt.claim.sub',pg_temp.fixture_id($1)::text,true) $$;

select ok(not has_table_privilege('anon','public.coach_connections','select,insert,update,delete'),
  'anonymous callers have no connection table access');
select ok(not has_table_privilege('authenticated','public.coach_connections','select,insert,update,delete'),
  'app roles cannot inspect the roster, issue invitations or modify consent directly');
select ok(not has_function_privilege('anon','public.my_coach_v1(uuid)','execute'),
  'signed out clients cannot see invitations');
select ok(not has_function_privilege('anon','public.coach_client_connection_v1(uuid,text)','execute'),
  'signed out trainers cannot read shared history');
select ok(not has_function_privilege('anon','public.respond_to_coach_v1(uuid,uuid,integer,text,boolean,boolean,text)','execute'),
  'signed out clients cannot respond');

set local role authenticated;
select pg_temp.sign_in('other');
select is(public.my_coach_v1(auth.uid()),null::jsonb,'another user sees no invitation');
select is(pg_temp.personal(),null::jsonb,'another user cannot impersonate the recipient');
select throws_ok($$select pg_temp.respond(0,'accept',true,true,'all')$$,'42501',null,
  'a stale recipient session cannot accept');
select throws_ok($$select public.respond_to_coach_v1(auth.uid(),pg_temp.fixture_id('invite'),0,'accept',true,true,'all')$$,
  '42501',null,'knowing the invitation ID does not let another user accept');

select pg_temp.sign_in('coach');
select is(pg_temp.trainer()->>'status','pending','trainer sees pending status');
select is(coalesce(pg_temp.trainer()->'workouts','[]'::jsonb),'[]'::jsonb,'no history before consent');
select is(public.coach_client_connection_v1(auth.uid(),'client-b'),null::jsonb,'different client remains unlinked');
select throws_ok($$select public.respond_to_coach_v1(auth.uid(),pg_temp.fixture_id('invite'),0,'accept',true,true,'all')$$,
  '42501',null,'trainer cannot accept on the client’s behalf');

select pg_temp.sign_in('recipient');
select ok(pg_temp.personal() @> jsonb_build_object('id',pg_temp.fixture_id('invite'),'status','pending',
  'revision',0,'coach','qacoach','sharing','{"strength":false,"cardio":false,"history":"connection"}'::jsonb),
  'invitation names the coach and starts with no independent sharing');
select ok((pg_temp.personal()->>'expiresAt')::timestamptz > now(),'invitation includes a future expiry');
select is(coalesce(pg_temp.personal()->'bookings','[]'::jsonb),'[]'::jsonb,'no bookings before consent');
select is(coalesce(pg_temp.personal()->'assignments','[]'::jsonb),'[]'::jsonb,'no assignments before consent');
select throws_ok($$select pg_temp.respond(0,'update',true,true,'all')$$,'42501',null,
  'updating permissions cannot bypass acceptance');
select throws_ok($$select pg_temp.respond(0,'accept',true,true,'unknown')$$,'42501',null,
  'unsupported history is rejected');

select pg_temp.respond(0,'accept',false,false,'connection');
select ok(pg_temp.personal() @> '{"status":"active","revision":1}'::jsonb,'recipient can connect without sharing');
select is(pg_temp.personal()->'bookings',jsonb_build_array(jsonb_build_object(
  'when',pg_temp.tomorrow(),'minutes',45,'service','Coaching','location','Studio','state','Booked')),
  'only this client’s upcoming booking and safe fields are returned');
select is(pg_temp.personal()->'assignments',jsonb_build_array(jsonb_build_object('when',pg_temp.tomorrow(),'title','Upper')),
  'only this client’s outstanding assignment summary is returned');
select ok(pg_temp.personal()::text not like '%Private%','roster, notes, intake, completed sessions and audit stay private');
select is((select count(*) from public.coach_workspaces),0::bigint,'connection does not grant Coach access');
select throws_ok($$select pg_temp.respond(0,'accept',true,true,'all')$$,'42501',null,'acceptance cannot be replayed');

select pg_temp.sign_in('coach');
select is(pg_temp.trainer()->'workouts','[]'::jsonb,'connected clients can keep all history private');
select throws_ok($$select pg_temp.respond(1,'update',true,true,'all')$$,'42501',null,'coach cannot opt the recipient in');

select pg_temp.sign_in('recipient');
select pg_temp.respond(1,'update',true,true,'connection');
select pg_temp.sign_in('coach');
select is(pg_temp.trainer()->'workouts','[]'::jsonb,'from connection excludes all earlier activity');

select pg_temp.sign_in('recipient');
select pg_temp.respond(2,'update',true,false,'four_weeks');
select pg_temp.sign_in('coach');
select is(jsonb_array_length(pg_temp.trainer()->'workouts'),1,'four weeks excludes older workouts and other owners');
select is(pg_temp.trainer() #> '{workouts,0,sets}','2'::jsonb,'mixed session counts strength sets only');
select is(pg_temp.trainer() #>> '{workouts,0,distance}',null::text,'mixed session hides unshared distance');

select pg_temp.sign_in('recipient');
select pg_temp.respond(3,'update',true,true,'three_months');
select pg_temp.sign_in('coach');
select is(jsonb_array_length(pg_temp.trainer()->'workouts'),2,'three months includes recent sessions and legacy lifts');
select is(pg_temp.trainer() #> '{workouts,0,distance}','2.5'::jsonb,'mixed session exposes opted-in kilometres');
select ok(pg_temp.trainer()::text not like '%Private%','no workout, exercise or set notes are shared');

select pg_temp.sign_in('other');
select is(pg_temp.trainer(),null::jsonb,'stale trainer session cannot read the shared history');
select is(public.coach_client_connection_v1(auth.uid(),'client-a'),null::jsonb,'client ID alone never grants history');
select throws_ok($$select public.respond_to_coach_v1(auth.uid(),pg_temp.fixture_id('invite'),4,'disconnect',false,false,'connection')$$,
  '42501',null,'another signed-in user cannot disconnect the recipient');

select pg_temp.sign_in('recipient');
select pg_temp.respond(4,'update',false,true,'all');
select throws_ok($$select pg_temp.respond(4,'update',true,true,'all')$$,'42501',null,
  'an older device cannot undo a permission withdrawal');
select pg_temp.sign_in('coach');
select is(jsonb_array_length(pg_temp.trainer()->'workouts'),2,'all-time cardio excludes strength-only sessions');
select is(pg_temp.trainer() #>> '{workouts,0,sets}',null::text,'withdrawn strength permission hides previously visible sets');
select is(pg_temp.trainer() #> '{workouts,1,distance}','5'::jsonb,'all-time includes older opted-in cardio');

select pg_temp.sign_in('recipient');
select pg_temp.respond(5,'disconnect',false,false,'connection');
select is(pg_temp.personal(),null::jsonb,'disconnect removes the Personal connection');
select throws_ok($$select pg_temp.respond(6,'accept',true,true,'all')$$,'42501',null,'disconnection needs a fresh invitation');
select pg_temp.sign_in('coach');
select is(pg_temp.trainer(),null::jsonb,'disconnect revokes the coach’s access immediately');
reset role;

select ok((select w.workspace = i.workspace and w.revision = i.revision
  from public.coach_workspaces w join initial_workspace i using(owner_id)),
  'acceptance, sharing and disconnect preserve the existing profile, booking, records and revision');
select is((select count(*) from public.workout_history where user_id=pg_temp.fixture_id('recipient')),
  3::bigint,'disconnect preserves Personal history');

-- A fresh invitation requires a new decision. Old IDs stay unusable.
insert into public.coach_connections(id,owner_id,client_id,recipient_id)
values (pg_temp.fixture_id('retry'),pg_temp.fixture_id('coach'),'client-a',pg_temp.fixture_id('recipient'));
set local role authenticated;
select pg_temp.sign_in('recipient');
select public.respond_to_coach_v1(auth.uid(),pg_temp.fixture_id('retry'),0,'decline',false,false,'connection');
select is(pg_temp.personal(),null::jsonb,'declining clears the invitation');
select throws_ok($$select public.respond_to_coach_v1(auth.uid(),pg_temp.fixture_id('retry'),1,'accept',true,true,'all')$$,
  '42501',null,'a declined invitation cannot be accepted later');
reset role;

insert into public.coach_connections(id,owner_id,client_id,recipient_id)
values (pg_temp.fixture_id('return'),pg_temp.fixture_id('coach'),'client-a',pg_temp.fixture_id('recipient'));
set local role authenticated;
select pg_temp.sign_in('recipient');
select public.respond_to_coach_v1(auth.uid(),pg_temp.fixture_id('return'),0,'accept',true,true,'all');
reset role;
select throws_ok($$insert into public.coach_connections(owner_id,client_id,recipient_id)
  values (pg_temp.fixture_id('coach'),'client-a',pg_temp.fixture_id('other'))$$,
  '23505',null,'an active profile cannot be assigned to a second account');
select throws_ok($$insert into public.coach_connections(owner_id,client_id,recipient_id)
  values (pg_temp.fixture_id('coach'),'client-b',pg_temp.fixture_id('recipient'))$$,
  '23505',null,'one recipient cannot hold a second open connection');
set local role authenticated;
select pg_temp.sign_in('coach');
select is(jsonb_array_length(pg_temp.trainer()->'workouts'),3,'new invitation can reconnect the same profile');
update public.coach_workspaces set workspace=jsonb_set(workspace,'{clients,1,status}','"Former"'), revision=revision+1
where owner_id=auth.uid();
select is(pg_temp.trainer(),null::jsonb,'removal revokes access');
update public.coach_workspaces set workspace=jsonb_set(workspace,'{clients,1,status}','"Active"'), revision=revision+1
where owner_id=auth.uid();
select is(pg_temp.trainer(),null::jsonb,'reactivation cannot silently restore historical consent');
reset role;

insert into public.coach_connections(id,owner_id,client_id,recipient_id)
values (pg_temp.fixture_id('invalid-data'),pg_temp.fixture_id('coach'),'client-a',pg_temp.fixture_id('recipient'));
set local role authenticated;
select pg_temp.sign_in('recipient');
select public.respond_to_coach_v1(auth.uid(),pg_temp.fixture_id('invalid-data'),0,'accept',true,true,'all');
select pg_temp.sign_in('coach');
-- The trainer can edit the workspace directly. A malformed collection must
-- not prevent the recipient from reaching their privacy controls.
update public.coach_workspaces
set workspace=jsonb_set(jsonb_set(workspace,'{slots}','{}'),'{clients,1,sessions}','null')
where owner_id=auth.uid();
select pg_temp.sign_in('recipient');
select ok(pg_temp.personal() @> '{"status":"active","bookings":[],"assignments":[]}'::jsonb,
  'non-array slots and null sessions still allow managing the connection');
select pg_temp.sign_in('coach');
update public.coach_workspaces
set workspace=jsonb_set(jsonb_set(workspace,'{slots}','null'),'{clients,1,sessions}','{}')
where owner_id=auth.uid();
select pg_temp.sign_in('recipient');
select ok(pg_temp.personal() @> '{"status":"active","bookings":[],"assignments":[]}'::jsonb,
  'null slots and non-array sessions still allow managing the connection');
select public.respond_to_coach_v1(auth.uid(),pg_temp.fixture_id('invalid-data'),1,'disconnect',false,false,'connection');
select is(pg_temp.personal(),null::jsonb,'a malformed workspace cannot block disconnection');
reset role;

insert into public.coach_connections(id,owner_id,client_id,recipient_id,expires_at)
values (pg_temp.fixture_id('expired'),pg_temp.fixture_id('coach'),'client-a',pg_temp.fixture_id('recipient'),now()-interval '1 day');
set local role authenticated;
select pg_temp.sign_in('recipient');
select is(pg_temp.personal(),null::jsonb,'expired invitations disappear');
select throws_ok($$select public.respond_to_coach_v1(auth.uid(),pg_temp.fixture_id('expired'),0,'accept',true,true,'all')$$,
  '42501',null,'expired invitations cannot be accepted');
reset role;

select * from finish();
rollback;

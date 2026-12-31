begin;
create extension if not exists pgtap with schema extensions;
select plan(9);
insert into auth.users(id,email) values
 ('11111111-1111-4111-8111-111111111111','coach-owner@test.local'),
 ('22222222-2222-4222-8222-222222222222','coach-other@test.local');
insert into public.coach_workspaces(owner_id) values ('11111111-1111-4111-8111-111111111111');

select ok(not has_table_privilege('anon','public.coach_workspaces','select'),'no anonymous read');
select ok(not has_any_column_privilege('anon','public.coach_workspaces','update'),'no anonymous changes');
select ok(not has_table_privilege('authenticated','public.coach_workspaces','insert'),'no self-enrolment');
select ok(not has_column_privilege('authenticated','public.coach_workspaces','owner_id','update'),'owner is immutable');

set local role authenticated;
set local request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
select is((select count(*) from public.coach_workspaces),1::bigint,'provisioned owner can enter');
update public.coach_workspaces set workspace='{"version":1}', revision=1 where revision=0;
select is((select revision from public.coach_workspaces),1::bigint,'owner can save');
update public.coach_workspaces set revision=2 where revision=0;
select is((select revision from public.coach_workspaces),1::bigint,'stale save is ignored');

set local request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';
select is((select count(*) from public.coach_workspaces),0::bigint,'other users have no workspace');
update public.coach_workspaces set workspace='{}';
reset role;
select is((select workspace from public.coach_workspaces where owner_id='11111111-1111-4111-8111-111111111111'),'{"version":1}'::jsonb,'other users cannot alter the workspace');
select * from finish();
rollback;

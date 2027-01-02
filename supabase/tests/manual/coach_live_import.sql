-- Run in an isolated migrated database with a privileged SQL connection.
begin;

do $$
declare client_user uuid:=gen_random_uuid(); conn uuid; o uuid; doc jsonb; i int; a jsonb; h uuid;
begin
  o:=gen_random_uuid(); i:=0;
  insert into auth.users(id) values(o);
  insert into public.profiles(id) values(o);
  doc:='{"clients":[{"id":"self","status":"Active","sessions":[]}]}';
  insert into public.coach_workspaces(owner_id,workspace) values(o,doc);
  insert into public.coach_connections(owner_id,client_id,recipient_id,status,accepted_at)
    values(o,'self',o,'active',now()-interval '1 hour');
  a:=jsonb_build_object('id','test-coach-sync','completed',floor(extract(epoch from now())*1000),
    'live','{"seconds":1200,"exercises":[{"target":{"name":"Outdoor Run"},"sets":[{"done":true,"cardio":{"distance":"5","minutes":"20","seconds":"00"}}]},{"target":{"name":"Hammer Curl"},"sets":[{"done":true,"reps":"7","weight":"10.5"},{"done":false,"reps":"9","weight":"42"}]}]}'::jsonb);
  doc:=jsonb_set(doc,array['clients',i::text,'sessions'],jsonb_build_array(a,a||'{"id":"test-unfinished","completed":null}',a||'{"id":"test-linked","historyId":"linked"}')||(doc#>array['clients',i::text,'sessions']));
  update public.coach_workspaces set workspace=doc where owner_id=o;
  update public.coach_workspaces set workspace=doc where owner_id=o;
  select history_id into strict h from coach_sync.receipts where owner_id=o and session_id='test-coach-sync';
  if exists(select from coach_sync.receipts where owner_id=o and session_id in ('test-unfinished','test-linked')) or
    not (select count(*)=2 and count(*) filter(where distance=5 and time_seconds=1200)=1 and count(*) filter(where weight=10.5 and reps=7)=1
      from public.workout_exercise_history e join public.workout_set_history s on s.workout_exercise_history_id=e.id where e.workout_history_id=h)
    then raise exception 'Coach history mismatch'; end if;
  insert into auth.users(id) values(client_user);
  insert into public.profiles(id) values(client_user);
  insert into public.coach_connections(owner_id,client_id,recipient_id,status,accepted_at)
    values(o,'client',client_user,'active',now()-interval '1 hour') returning id into conn;
  doc:=jsonb_set(doc,'{clients,1}',jsonb_build_object('id','client','status','Active','sessions',
    jsonb_build_array(a||jsonb_build_object('id','client-first','completed',floor(extract(epoch from now())*1000)+1000))));
  update public.coach_workspaces set workspace=doc where owner_id=o;
  if exists(select from public.workout_history where user_id=client_user) then raise exception 'Missing consent'; end if;
  perform set_config('request.jwt.claim.sub',client_user::text,true);
  perform public.set_coach_history_import_v1(conn,true);
  perform set_config('request.jwt.claim.sub',o::text,true);
  update public.coach_workspaces set workspace=doc where owner_id=o;
  if (select count(*) from public.workout_history where user_id=client_user)<>1 then raise exception 'No client history'; end if;
  perform set_config('request.jwt.claim.sub',client_user::text,true);
  perform public.set_coach_history_import_v1(conn,false);
  doc:=jsonb_set(doc,'{clients,1,sessions,0,id}','"client-second"');
  update public.coach_workspaces set workspace=doc where owner_id=o;
  if (select count(*) from public.workout_history where user_id=client_user)<>1 then raise exception 'Revocation failed'; end if;
end $$;

rollback;

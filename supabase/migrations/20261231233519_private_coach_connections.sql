-- Invitations are provisioned by an administrator against immutable user IDs.
-- Never put consent, a recipient ID or Personal history in the editable roster.
create table public.coach_connections (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.coach_workspaces(owner_id) on delete cascade,
  client_id text not null check (client_id not in ('', 'self')),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','active','declined','disconnected')),
  expires_at timestamptz not null default now() + interval '14 days',
  accepted_at timestamptz,
  revision integer not null default 0,
  strength boolean not null default false,
  cardio boolean not null default false,
  history text not null default 'connection' check (history in ('connection','four_weeks','three_months','all')),
  check (owner_id <> recipient_id),
  check (status <> 'active' or accepted_at is not null),
  check (status = 'active' or not (strength or cardio))
);
alter table public.coach_connections enable row level security;
revoke all on public.coach_connections from public, anon, authenticated;
-- Retire an expired invitation before issuing a replacement.
create unique index coach_open_client on public.coach_connections(owner_id,client_id)
  where status in ('pending','active');
create unique index coach_open_recipient on public.coach_connections(recipient_id)
  where status in ('pending','active');

-- A deleted, ambiguous or former profile cannot regain access through reactivation.
create function public.retire_coach_connections_v1() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.coach_connections c
    set status='disconnected', revision=revision+1, strength=false, cardio=false, history='connection'
    where c.owner_id=new.owner_id and c.status in ('pending','active')
      and not (select count(*)=1 and bool_and(coalesce(person->>'status' in ('Active','Paused'),false))
        from jsonb_array_elements(case when jsonb_typeof(new.workspace->'clients')='array'
          then new.workspace->'clients' else '[]'::jsonb end) person
        where person->>'id'=c.client_id);
  return new;
end;
$$;
revoke all on function public.retire_coach_connections_v1() from public,anon,authenticated;
create trigger retire_coach_connections after update of workspace on public.coach_workspaces
  for each row execute function public.retire_coach_connections_v1();

-- Only the signed-in recipient may decide. Compare-and-set prevents stale
-- devices and duplicate requests from restoring permissions.
create function public.respond_to_coach_v1(
  p_user_id uuid, p_id uuid, p_revision integer, p_action text,
  p_strength boolean, p_cardio boolean, p_history text
) returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.coach_connections c
  set status=case p_action when 'decline' then 'declined' when 'disconnect' then 'disconnected' else 'active' end,
      accepted_at=case when p_action='accept' then clock_timestamp() else accepted_at end,
      revision=revision+1,
      strength=p_action in ('accept','update') and p_strength,
      cardio=p_action in ('accept','update') and p_cardio,
      history=case when p_action in ('accept','update') then p_history else 'connection' end
  where c.id=p_id and c.revision=p_revision
    and c.recipient_id=auth.uid() and c.recipient_id=p_user_id
    and p_strength is not null and p_cardio is not null
    and p_history in ('connection','four_weeks','three_months','all')
    and ((p_action in ('accept','decline') and c.status='pending' and c.expires_at>clock_timestamp())
      or (p_action in ('update','disconnect') and c.status='active'));
  if not found then
    raise exception 'Connection unavailable or changed' using errcode='42501';
  end if;
end;
$$;
revoke all on function public.respond_to_coach_v1(uuid,uuid,integer,text,boolean,boolean,text) from public,anon,authenticated;
grant execute on function public.respond_to_coach_v1(uuid,uuid,integer,text,boolean,boolean,text) to authenticated;

-- Never return raw roster JSON, even for accepted relationships.
create function public.my_coach_v1(p_user_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id',c.id,'revision',c.revision,'status',c.status,'coach',coalesce(trim(p.username),''),
    'expiresAt',c.expires_at,
    'sharing',jsonb_build_object('strength',c.strength,'cardio',c.cardio,'history',c.history),
    'bookings',coalesce(case when c.status='active' then (
      select jsonb_agg(jsonb_build_object('when',s->'when','minutes',s->'minutes',
        'service',case when jsonb_typeof(s->'service')='string' then left(s->>'service',160) else 'Session' end,
        'location',case when jsonb_typeof(s->'location')='string' then left(s->>'location',240) else '' end,
        'state','Booked') order by s->'when')
      from (
        select s from jsonb_array_elements(case when jsonb_typeof(w.workspace->'slots')='array'
          then w.workspace->'slots' else '[]'::jsonb end) s
        where s->>'client'=c.client_id and s->>'state'='Booked'
          and s->>'cancelled' is distinct from 'true' and s->>'attendedAt' is null and s->>'noShowAt' is null
          and s->'minutes' > '0'::jsonb and s->'minutes' <= '1440'::jsonb
          and s->'when' between to_jsonb(extract(epoch from now())*1000) and '8640000000000000'::jsonb
        order by s->'when' limit 30
      ) visits
    ) end,'[]'::jsonb),
    'assignments',coalesce(case when c.status='active' then (
      select jsonb_agg(jsonb_build_object('when',a->'when','title',left(a#>>'{plan,title}',160)) order by a->'when')
      from (
        select a from jsonb_array_elements(case when jsonb_typeof(w.workspace->'clients')='array'
          then w.workspace->'clients' else '[]'::jsonb end) person
        cross join lateral jsonb_array_elements(case when jsonb_typeof(person->'sessions')='array'
          then person->'sessions' else '[]'::jsonb end) a
        where person->>'id'=c.client_id and a->>'completed' is null
          and a->'when' between '0'::jsonb and '8640000000000000'::jsonb and jsonb_typeof(a#>'{plan,title}')='string'
        order by a->'when' limit 30
      ) assigned
    ) end,'[]'::jsonb))
  from public.coach_connections c
  join public.coach_workspaces w on w.owner_id=c.owner_id
  left join public.profiles p on p.id=c.owner_id
  where c.recipient_id=auth.uid() and c.recipient_id=p_user_id
    and (c.status='active' or (c.status='pending' and c.expires_at>now()));
$$;
revoke all on function public.my_coach_v1(uuid) from public,anon,authenticated;
grant execute on function public.my_coach_v1(uuid) to authenticated;

-- Read through the current grant on every request. Filter the sets before
-- aggregating so that mixed sessions never include unselected totals.
create function public.coach_client_connection_v1(p_user_id uuid,p_client_id text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'status',c.status,
    'sharing',jsonb_build_object('strength',c.strength,'cardio',c.cardio,'history',c.history),
    'workouts',coalesce(case when c.status='active' and (c.strength or c.cardio) then (
      select jsonb_agg(jsonb_build_object(
        'when',extract(epoch from summary.completed_at)*1000,'title',summary.title,
        'sets',summary.sets,'distance',summary.distance) order by summary.completed_at desc)
      from (
        select h.id,h.completed_at,coalesce(w.title,'Workout') title,
          nullif(count(*) filter (where coalesce(e.type,'strength')='strength'),0) sets,
          sum(greatest(s.distance,0)) filter (where e.type='cardio') distance
        from public.workout_history h
        join public.workout_exercise_history x on x.workout_history_id=h.id
        join public.exercises e on e.id=x.exercise_id
        join public.workout_set_history s on s.workout_exercise_history_id=x.id
        left join public.workouts w on w.id=h.workout_id and w.user_id=h.user_id
        where h.user_id=c.recipient_id and h.completed_at<=now()
          and h.completed_at>=case c.history when 'connection' then c.accepted_at
            when 'four_weeks' then now()-interval '4 weeks'
            when 'three_months' then now()-interval '3 months'
            when 'all' then '-infinity'::timestamptz end
          and ((c.strength and coalesce(e.type,'strength')='strength') or (c.cardio and e.type='cardio'))
        group by h.id,w.title
        order by h.completed_at desc,h.id limit 30
      ) summary
    ) end,'[]'::jsonb))
  from public.coach_connections c
  where c.owner_id=auth.uid() and c.owner_id=p_user_id and c.client_id=p_client_id
    and (c.status='active' or (c.status='pending' and c.expires_at>now()));
$$;
revoke all on function public.coach_client_connection_v1(uuid,text) from public,anon,authenticated;
grant execute on function public.coach_client_connection_v1(uuid,text) to authenticated;

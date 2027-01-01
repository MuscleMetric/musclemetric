-- Keep upcoming assignments visible when many older ones are incomplete.
create or replace function public.my_coach_v1(p_user_id uuid)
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
      with assigned as (
        select a->'when' as at, left(a#>>'{plan,title}',160) as title
        from jsonb_array_elements(case when jsonb_typeof(w.workspace->'clients')='array'
          then w.workspace->'clients' else '[]'::jsonb end) person
        cross join lateral jsonb_array_elements(case when jsonb_typeof(person->'sessions')='array'
          then person->'sessions' else '[]'::jsonb end) a
        where person->>'id'=c.client_id and a->>'completed' is null
          and a->'when' between '0'::jsonb and '8640000000000000'::jsonb and jsonb_typeof(a#>'{plan,title}')='string'
      )
      select jsonb_agg(jsonb_build_object('when',at,'title',title) order by at)
      from (
        -- Everything from the last day on, so "today" survives any time zone.
        (select at,title from assigned
          where at >= to_jsonb(extract(epoch from now()-interval '1 day')*1000)
          order by at limit 30)
        union all
        -- Only the most recent overdue items, so they never crowd out upcoming ones.
        (select at,title from assigned
          where at < to_jsonb(extract(epoch from now()-interval '1 day')*1000)
          order by at desc limit 5)
      ) picked
    ) end,'[]'::jsonb))
  from public.coach_connections c
  join public.coach_workspaces w on w.owner_id=c.owner_id
  left join public.profiles p on p.id=c.owner_id
  where c.recipient_id=auth.uid() and c.recipient_id=p_user_id
    and (c.status='active' or (c.status='pending' and c.expires_at>now()));
$$;

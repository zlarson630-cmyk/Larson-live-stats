create table public.basketball_season_coaches (
 owner_id uuid references auth.users on delete cascade,
 season_key text not null check(length(season_key) between 1 and 200),
 coach_id uuid references auth.users on delete cascade,
 primary key(owner_id,season_key,coach_id)
);
alter table public.basketball_season_coaches enable row level security;
revoke all on public.basketball_season_coaches from public,anon,authenticated;
grant select,delete on public.basketball_season_coaches to authenticated;
create policy own_coaching on public.basketball_season_coaches for select to authenticated
 using(auth.uid() in (owner_id,coach_id));
create policy remove_coaching on public.basketball_season_coaches for delete to authenticated using(owner_id=auth.uid());
create function public.set_season_coach(team_season text,coach_email text,allow_access boolean)
returns void language plpgsql security definer set search_path='' as $$
declare recipient uuid;
begin
 if auth.uid() is null then raise exception 'Sign in first.'; end if;
 select id into recipient from auth.users where lower(email)=lower(trim(coach_email)) and email_confirmed_at is not null and deleted_at is null;
 if recipient is null then raise exception 'Use the email of a confirmed Larson Live Stats account.'; end if;
 if allow_access then
 insert into public.basketball_season_coaches values(auth.uid(),team_season,recipient) on conflict do nothing;
 else delete from public.basketball_season_coaches where owner_id=auth.uid() and season_key=team_season and coach_id=recipient;
 end if;
end $$;
create function public.can_edit_basketball_season(account_id uuid,team_season text) returns boolean
language sql stable security invoker set search_path='' as $$
 select account_id=auth.uid() or exists(select from public.basketball_season_coaches
 where owner_id=account_id and season_key=team_season and coach_id=auth.uid())
$$;
create table public.basketball_season_entries (
 id uuid primary key default gen_random_uuid(),owner_id uuid not null references auth.users on delete cascade,
 season_key text not null check(length(season_key) between 1 and 200),game_day date not null,
 opponent text not null check(length(trim(opponent)) between 1 and 90),
 points integer not null check(points between 0 and 999),opponent_points integer not null check(opponent_points between 0 and 999),
 players jsonb not null check(jsonb_typeof(players)='array' and jsonb_array_length(players)<=100 and octet_length(players::text)<=100000),
 version integer not null default 1
);
create unique index season_entry_match on public.basketball_season_entries(owner_id,season_key,game_day,lower(trim(opponent)));
alter table public.basketball_season_entries enable row level security;
revoke all on public.basketball_season_entries from public,anon,authenticated;
grant select on public.basketball_season_entries to authenticated;
grant insert(owner_id,season_key,game_day,opponent,points,opponent_points,players),update(game_day,opponent,points,opponent_points,players,version) on public.basketball_season_entries to authenticated;
create policy season_book_access on public.basketball_season_entries for all to authenticated
 using(public.can_edit_basketball_season(owner_id,season_key)) with check(public.can_edit_basketball_season(owner_id,season_key));
create function basketball_private.season_box(input_state jsonb, school_side text) returns jsonb language sql stable set search_path='' as $$
 with game as (select input_state s
  ), sides(side) as (values ('away'),('home')), plays as (
    select e, seq, e->>'team' as side, e->>'kind' as kind,
      case when e->>'points' in ('1','2','3') then (e->>'points')::int else 0 end as points
    from game cross join lateral jsonb_array_elements(
      case when jsonb_typeof(s->'events')='array' then s->'events' else '[]'::jsonb end
    ) with ordinality as events(e,seq) where e->>'team' in ('away','home')
  ), credits as (
    select c.side,case when c.jersey ~ '^[0-9]{1,2}$' or c.jersey='team' then regexp_replace(c.jersey,'^0([1-9])$','\1') else 'Unassigned' end as jersey,
      c.stat,c.amount
    from plays p cross join lateral (values
      (p.side,e->>'scorer','pts',case when kind='score' then points end),
      (p.side,e->>'scorer','fgm',case when kind='score' and points in (2,3) then 1 end),
      (p.side,e->>'scorer','fga',case when kind in ('score','miss') and points in (2,3) then 1 end),
      (p.side,e->>'scorer','tm',case when kind='score' and points=3 then 1 end),
      (p.side,e->>'scorer','ta',case when kind in ('score','miss') and points=3 then 1 end),
      (p.side,e->>'scorer','ftm',case when kind='score' and points=1 then 1 end),
      (p.side,e->>'scorer','fta',case when kind in ('score','miss') and points=1 then 1 end),
      (p.side,e->>'assist','ast',case when kind='score' and points>1 and e->>'assist' ~ '^[0-9]{1,2}$' then 1 end),
      (p.side,e->>'player','pf',case when kind='foul' then 1 end),
      (p.side,e->>'player','reb',case when kind='rebound' then 1 end),
      (p.side,e->>'player','stl',case when kind='steal' then 1 end),
      (p.side,e->>'player','blk',case when kind='block' then 1 end),
      (p.side,coalesce(e->>'player','team'),'to',case when kind='turnover' then 1 end),
      (case when kind='miss' and points=1 and e#>>'{rebound,type}'='offensive' and e#>>'{rebound,player}'='team'
         then p.side else e#>>'{rebound,team}' end,e#>>'{rebound,player}','reb',1),
      (e#>>'{block,team}',e#>>'{block,player}','blk',1),
      (e#>>'{steal,team}',e#>>'{steal,player}','stl',1)
    ) c(side,jersey,stat,amount)
    where c.side in ('home','away') and c.amount>0
  ), stats as (
    select side,jersey,jsonb_object_agg(stat,total) as line
    from (select side,jersey,stat,sum(amount) as total from credits group by side,jersey,stat) counts
    group by side,jersey
  ), team_totals as (
    select side,jsonb_object_agg(stat,total) as line from (
      select side,stat,sum(amount) as total from credits group by side,stat
    ) counts group by side
  ), roster as (
    select side,regexp_replace(p->>'number','^0([1-9])$','\1') as jersey,max(case when jsonb_typeof(p->'name')='string' then left(p->>'name',100) end) as name
    from game cross join sides cross join lateral jsonb_array_elements(
      case when jsonb_typeof(s->'rosters'->side)='array' then s->'rosters'->side else '[]'::jsonb end
    ) p where p->>'number' ~ '^[0-9]{1,2}$'
    group by side,2
  ), players as (
    select side,jersey,name,coalesce(line,'{}'::jsonb) as line from stats full join roster using(side,jersey)
  )
 select coalesce(jsonb_agg(jsonb_build_object('number',jersey,'name',name,'stats',line) order by jersey),'[]'::jsonb)
 from players where side=school_side;
$$;
revoke all on function basketball_private.season_box(jsonb,text) from public,anon,authenticated;
create function public.read_basketball_season(account_id uuid,team_season text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare finals jsonb; roster text; parts text[]:=string_to_array(team_season,'|');
begin
 if public.can_edit_basketball_season(account_id,team_season) is not true then raise exception 'Season access required.' using errcode='42501'; end if;
 if cardinality(parts)<>4 then raise exception 'Choose a season roster.'; end if;
 select rosters->>(array_to_string(parts[1:3],'|') || case when parts[4]='varsity' then '' else '|'||parts[4] end)
 into roster from public.account_roster_libraries where owner_id=account_id;
 select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'game_day',((coalesce(nullif(s->>'scheduledAt','')::timestamptz,nullif(s->>'finalAt','')::timestamptz,g.updated_at)) at time zone 'America/Chicago')::date,
 'opponent',s->>other,'points',s->'scores'->side,'opponent_points',s->'scores'->other,
 'mode',coalesce(s->>'scoringMode','streamlined'),'partial',s->>'statCoveragePartial'='true',
 'attempts',s#>>'{modeHistory,-1,phoneAttempts}'='true','phone',s->>'phoneBookStats'='true',
 'players',basketball_private.season_box(s,side))),'[]'::jsonb)
 into finals from public.live_games g cross join lateral (select g.state s) gs
 cross join (values ('home','away'),('away','home')) sides(side,other)
 where g.owner_id=account_id and coalesce(s->>'sport','basketball')='basketball'
 and (s->>'libraryStatus'='completed' or s->>'finished'='true') and coalesce(s->>'libraryStatus','')<>'trash'
 and lower(trim(s->>side))=parts[1]
 and lower(coalesce(s->'teamSeasons'->side->>'program',s->'programs'->>side))=parts[2]
 and replace(replace(coalesce(s->'teamSeasons'->side->>'season',s->'seasons'->>side),'-','–'),'–20','–')=parts[3]
 and lower(coalesce(s->'teamSeasons'->side->>'level',s->'levels'->>side,'varsity'))=parts[4];
 return jsonb_build_object('roster',coalesce(roster,''),'games',finals);
end $$;
revoke all on function public.read_basketball_season(uuid,text),public.set_season_coach(text,text,boolean),public.can_edit_basketball_season(uuid,text) from public,anon;
grant execute on function public.read_basketball_season(uuid,text),public.set_season_coach(text,text,boolean),public.can_edit_basketball_season(uuid,text) to authenticated;

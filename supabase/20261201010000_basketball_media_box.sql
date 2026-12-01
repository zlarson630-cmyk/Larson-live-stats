-- Sharing a game publishes its box score. Ownership and private game state stay in live_games.
create table public.basketball_media_shares (
  game_id text primary key references public.live_games(id) on delete cascade
);
alter table public.basketball_media_shares enable row level security;
revoke all on public.basketball_media_shares from public, anon, authenticated;
grant select, insert on public.basketball_media_shares to authenticated;
create policy "Owners see their basketball media shares" on public.basketball_media_shares
for select to authenticated using (exists (
  select 1 from public.live_games g where g.id=game_id and g.owner_id=(select auth.uid())
));
create policy "Owners share basketball box scores" on public.basketball_media_shares
for insert to authenticated with check (exists (
  select 1 from public.live_games g where g.id=game_id and g.owner_id=(select auth.uid())
    and coalesce(g.state->>'sport','basketball')='basketball'
    and g.state->>'libraryStatus' is distinct from 'trash'
));

create function basketball_private.media_box(game_code text)
returns jsonb language sql stable security definer set search_path=''
as $$
  with game as (
    select g.state as s,b as board from public.basketball_media_shares m
    join public.live_games g on g.id=m.game_id
    join public.live_scoreboards b on b.id=g.id
    where m.game_id=game_code and coalesce(g.state->>'sport','basketball')='basketball'
      and g.state->>'libraryStatus' is distinct from 'trash'
  ), sides(side) as (values ('away'),('home')), plays as (
    select e, e->>'team' as side, e->>'kind' as kind,
      case when e->>'points' in ('1','2','3') then (e->>'points')::int else 0 end as points
    from game cross join lateral jsonb_array_elements(
      case when jsonb_typeof(s->'events')='array' then s->'events' else '[]'::jsonb end
    ) e where e->>'team' in ('away','home')
  ), credits as (
    select c.side,case when c.jersey ~ '^[0-9]{1,2}$' or c.jersey='team' then c.jersey else 'Unassigned' end as jersey,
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
    select side,p->>'number' as jersey,max(case when jsonb_typeof(p->'name')='string' then left(p->>'name',100) end) as name
    from game cross join sides cross join lateral jsonb_array_elements(
      case when jsonb_typeof(s->'rosters'->side)='array' then s->'rosters'->side else '[]'::jsonb end
    ) p where p->>'number' ~ '^[0-9]{1,2}$'
    group by side,p->>'number'
  ), players as (
    select side,jersey,name,coalesce(line,'{}'::jsonb) as line from stats full join roster using(side,jersey)
  ), periods as (
    select side,(e->>'period')::int as period,sum(points) as pts from plays
    where kind='score' and e->>'period' ~ '^[1-9][0-9]?$' group by side,(e->>'period')::int
  )
  select jsonb_build_object(
    'scoreboard',jsonb_build_object(
      'home', (board).home,'away',(board).away,'home_score',(board).home_score,'away_score',(board).away_score,
      'home_color',(board).home_color,'away_color',(board).away_color,'period',(board).period,
      'seconds',(board).seconds,'running',(board).running,'started_at',(board).started_at,'updated_at',(board).updated_at
    ),
    'mode',case when s->>'scoringMode' in ('basic','full','fullchart') then s->>'scoringMode' else 'streamlined' end,
    'phoneBook',s->>'phoneBookStats'='true','partial',s->>'statCoveragePartial'='true',
    'format',case when s->>'clockFormat'='halves' then 'halves' else 'quarters' end,
    'final',coalesce(s->>'libraryStatus'='completed' or s->>'finished'='true',false),
    'teams',(select jsonb_object_agg(side,jsonb_build_object(
      'name',left(coalesce(nullif(s->'teamBrands'->side->>'displayName',''),s->>side,side),100),
      'totals',coalesce((select line from team_totals where side=t.side),'{}'::jsonb),
      'players',case when s->>'scoringMode'='basic' and s->>'phoneBookStats' is distinct from 'true' then '[]'::jsonb else coalesce((select jsonb_agg(jsonb_build_object('number',p.jersey,'name',p.name,'stats',p.line)
        order by case when p.jersey ~ '^[0-9]+$' then p.jersey::int else 100 end,p.jersey)
        from players p where p.side=t.side),'[]'::jsonb) end,
      'periods',coalesce((select jsonb_object_agg(p.period,p.pts) from periods p where p.side=t.side),'{}'::jsonb)
    )) from sides t)
  ) from game;
$$;

create function public.basketball_media_box(game_code text)
returns jsonb language sql stable security invoker set search_path=''
as $$ select basketball_private.media_box(game_code); $$;
revoke all on function basketball_private.media_box(text), public.basketball_media_box(text) from public;
grant execute on function basketball_private.media_box(text), public.basketball_media_box(text) to anon, authenticated;

-- Keep the operator’s team comparison consistent with scorebook coverage.
create or replace function broadcast_private.basketball_operator_comparison(game_code text)
returns jsonb language sql stable security definer set search_path = '' as $$
  with game as (
    select g.state, s.home, s.away, s.home_score, s.away_score,
      (coalesce(g.state->>'scoringMode','streamlined') not in ('full','fullchart')
       or coalesce(g.state->>'statCoveragePartial','false')='true') as book
    from public.live_games as g join public.live_scoreboards as s on s.id = g.id
    where g.id = game_code and broadcast_private.can_operate_basketball_graphics(game_code)
  ), shots as (
    select e->>'team' as side, e->>'kind' as kind, e->>'points' as points, e->>'assist' as assist
    from game, lateral jsonb_array_elements(case when jsonb_typeof(state->'events')='array'
      then state->'events' else '[]'::jsonb end) as e
    where e->>'kind' in ('score','miss')
  ), teams(side, sort_key) as (values ('away',0),('home',1)), totals as (
    select t.side,t.sort_key,
      count(*) filter (where points in ('2','3') and kind='score') as fgm,
      count(*) filter (where points in ('2','3')) as fga,
      count(*) filter (where points='3' and kind='score') as tpm,
      count(*) filter (where points='3') as tpa,
      count(*) filter (where points='1' and kind='score') as ftm,
      count(*) filter (where points='1') as fta,
      count(*) filter (where points in ('2','3') and kind='score' and assist ~ '^[0-9]{1,2}$') as ast
    from teams as t left join shots as s on t.side=s.side
    group by t.side,t.sort_key
  )
  select jsonb_agg(jsonb_build_object(
    'name', left(case side when 'home' then home else away end,100),
    'values', jsonb_build_array(
      case side when 'home' then home_score else away_score end,
      case when book then fgm||' made' else fgm||'–'||fga||case when fga>0 then ' ('||round(100.0*fgm/fga)||'%)' else '' end end,
      case when book then tpm||' made' else tpm||'–'||tpa||case when tpa>0 then ' ('||round(100.0*tpm/tpa)||'%)' else '' end end,
      case when book then ftm||' made' else ftm||'–'||fta||case when fta>0 then ' ('||round(100.0*ftm/fta)||'%)' else '' end end,
      case when book then to_jsonb('—'::text) else to_jsonb(ast) end, state->'fouls'->side, state->'timeouts'->side
    )
  ) order by sort_key)
  from totals cross join game;
$$;

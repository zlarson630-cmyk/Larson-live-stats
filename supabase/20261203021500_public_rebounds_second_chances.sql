create or replace function basketball_private.media_box(game_code text)
returns jsonb language sql stable security definer set search_path=''
as $$
  with game as (
    select g.state as s,b as board,m.game_id is not null as shared from public.live_games g
    join public.live_scoreboards b on b.id=g.id
    left join public.basketball_media_shares m on m.game_id=g.id
    where g.id=game_code and coalesce(g.state->>'sport','basketball')='basketball'
      and g.state->>'libraryStatus' is distinct from 'trash'
  ), sides(side) as (values ('away'),('home')), plays as (
    select e, seq, e->>'team' as side, e->>'kind' as kind,
      case when e->>'points' in ('1','2','3') then (e->>'points')::int else 0 end as points
    from game cross join lateral jsonb_array_elements(
      case when jsonb_typeof(s->'events')='array' then s->'events' else '[]'::jsonb end
    ) with ordinality as events(e,seq) where e->>'team' in ('away','home')
  ), scores as (
    -- The scorer prepends plays. Ordinality retains the order of makes at the same clock time.
    select side,points,seq,
      case when e->>'period' ~ '^[1-9][0-9]?$' then (e->>'period')::int end as period,
      case when e->>'time' ~ '^[0-9]{1,2}:[0-5][0-9]$' then e->>'time' end as clock,
      sum(case when side='home' then points else -points end) over (order by seq desc) as margin,
      row_number() over (order by seq desc) - row_number() over (partition by side order by seq desc) as streak
    from plays where kind='score' and points>0
  ), runs as (
    select side,sum(points) as points,max(seq) as first_play,
      (array_agg(period order by seq desc))[1] as start_period,(array_agg(clock order by seq desc))[1] as start_clock,
      (array_agg(period order by seq))[1] as end_period,(array_agg(clock order by seq))[1] as end_clock
    from scores group by side,streak
  ), best_runs as (
    select distinct on (side) * from runs order by side,points desc,first_play desc
  ), flow as (
    select coalesce(sum(points) filter(where side='home'),0) as home_points,
      coalesce(sum(points) filter(where side='away'),0) as away_points,
      greatest(max(margin),0) as home_lead,greatest(-min(margin),0) as away_lead
    from scores
  ), rebounds as (
    select seq,side,e->>'player' as jersey,e->>'reboundType' as rebound_type
    from plays where kind='rebound'
    union all
    select seq,case when points=1 and e#>>'{rebound,type}'='offensive'
                       and e#>>'{rebound,player}'='team' then side else e#>>'{rebound,team}' end,
      e#>>'{rebound,player}',e#>>'{rebound,type}'
    from plays where kind='miss' and jsonb_typeof(e->'rebound')='object'
  ), possession_marks as (
    -- Oldest first; a timeout, foul or another own miss does not exhaust a chance.
    select p.seq,p.side,p.points,p.kind,t.side as team,p.e->>'period' as period,
      case
        when exists(select 1 from rebounds r where r.seq=p.seq and r.side=t.side and r.rebound_type='offensive')
          then true
        when p.kind in ('turnover','steal') or (p.kind='jump-ball' and p.side<>t.side)
          or (p.kind in ('score','miss') and p.points in (2,3)
            and (p.kind='score' or p.side<>t.side))
          or exists(select 1 from rebounds r where r.seq=p.seq and
            (r.side<>t.side or r.rebound_type is distinct from 'offensive'))
          then false
      end as retained
    from plays p cross join sides t
  ), possession_context as (
    select *,min(seq) filter(where retained is not null) over (
      partition by team,period order by seq desc rows between unbounded preceding and 1 preceding
    ) as previous_mark
    from possession_marks
  ), second_chances as (
    select c.team as side,sum(c.points) as points
    from possession_context c join possession_marks m
      on m.team=c.team and m.seq=c.previous_mark and m.retained
    where c.kind='score' and c.points in (2,3) and c.side=c.team and c.period ~ '^[1-9][0-9]?$'
    group by c.team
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
      (p.side,e->>'player','stl',case when kind='steal' then 1 end),
      (p.side,e->>'player','blk',case when kind='block' then 1 end),
      (p.side,coalesce(e->>'player','team'),'to',case when kind='turnover' then 1 end),
      (e#>>'{block,team}',e#>>'{block,player}','blk',1),
      (e#>>'{steal,team}',e#>>'{steal,player}','stl',1)
    ) c(side,jersey,stat,amount)
    where c.side in ('home','away') and c.amount>0
    union all
    select r.side,case when r.jersey ~ '^[0-9]{1,2}$' or r.jersey='team' then regexp_replace(r.jersey,'^0([1-9])$','\1') else 'Unassigned' end,
      stat,1
    from rebounds r cross join lateral (
      select 'reb' as stat union all
      select case r.rebound_type when 'offensive' then 'oreb' when 'defensive' then 'dreb' end
    ) k where r.side in ('home','away') and k.stat is not null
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
  ), periods as (
    select side,(e->>'period')::int as period,sum(points) as pts from plays
    where kind='score' and e->>'period' ~ '^[1-9][0-9]?$' group by side,(e->>'period')::int
  )
  select jsonb_build_object(
    'teamOnly',coalesce((s->>'scoringMode'='basic' and s->>'phoneBookStats' is distinct from 'true'),false),
    'scoreboard',jsonb_build_object(
      'home', (board).home,'away',(board).away,'home_score',(board).home_score,'away_score',(board).away_score,
      'home_color',(board).home_color,'away_color',(board).away_color,'period',(board).period,
      'seconds',(board).seconds,'running',(board).running,'started_at',(board).started_at,'updated_at',(board).updated_at
    ),
    'broadcast',jsonb_build_object(
      'run',(select jsonb_build_object('side',side,'points',points) from runs order by first_play limit 1),
      'plays',case when not shared then '[]'::jsonb else (select coalesce(jsonb_agg(jsonb_build_object(
        'side',side,'kind',kind,'points',points,
        'period',case when e->>'period' ~ '^[1-9][0-9]?$' then (e->>'period')::int end,
        'clock',case when e->>'time' ~ '^[0-9]{1,2}:[0-5][0-9]$' then e->>'time' end,
        'jersey',case when jersey ~ '^[0-9]{1,2}$' then jersey end
      ) order by seq),'[]'::jsonb) from (
        select *,case when kind in ('score','miss') then e->>'scorer' else e->>'player' end as jersey
        from plays where kind in ('score','miss','foul','timeout','rebound','steal','block','turnover','sub')
        order by seq limit 5
      ) recent) end
    ),
    'trends',case when f.home_points=(board).home_score and f.away_points=(board).away_score then
      (select jsonb_object_agg(t.side,jsonb_build_object(
        'largestLead',case t.side when 'home' then f.home_lead else f.away_lead end,
        'run',case when r.points is not null then jsonb_build_object('points',r.points,
          'startPeriod',r.start_period,'startClock',r.start_clock,'endPeriod',r.end_period,'endClock',r.end_clock) end
      )) from sides t left join best_runs r using(side)) end,
    'reboundCoverage',s->>'scoringMode' in ('full','fullchart') or exists(select 1 from rebounds where side in ('home','away')),
    'mode',case when s->>'scoringMode' in ('basic','full','fullchart') then s->>'scoringMode' else 'streamlined' end,
    'phoneAttempts',s#>>'{modeHistory,-1,phoneAttempts}'='true',
    'phoneBook',s->>'phoneBookStats'='true','partial',s->>'statCoveragePartial'='true',
    'format',case when s->>'clockFormat'='halves' then 'halves' else 'quarters' end,
    'final',coalesce(s->>'libraryStatus'='completed' or s->>'finished'='true',false),
    'teams',(select jsonb_object_agg(side,jsonb_build_object(
      'name',left(coalesce(nullif(s->'teamBrands'->side->>'displayName',''),s->>side,side),100),
      'totals',coalesce((select line from team_totals where side=t.side),'{}'::jsonb),
      'secondChancePoints',coalesce((select points from second_chances where side=t.side),0),
      'players',case when (s->>'scoringMode'='basic' and s->>'phoneBookStats' is distinct from 'true') then '[]'::jsonb else coalesce((select jsonb_agg(jsonb_build_object('number',p.jersey,'name',p.name,'stats',p.line)
        order by case when p.jersey ~ '^[0-9]+$' then p.jersey::int else 100 end,p.jersey)
        from players p where p.side=t.side),'[]'::jsonb) end,
      'periods',coalesce((select jsonb_object_agg(p.period,p.pts) from periods p where p.side=t.side),'{}'::jsonb)
    )) from sides t)
  ) from game cross join flow f;
$$;

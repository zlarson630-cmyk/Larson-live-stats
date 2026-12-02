create function basketball_private.game_program(s jsonb) returns text
language sql immutable set search_path='' as $$
 with sides as (select distinct lower(coalesce(nullif(s->'programs'->>side,''),s->'teamSeasons'->side->>'program')) as program
 from unnest(array['home','away']) side)
 select case when coalesce(s->>'sport','basketball')='basketball' and count(program)=1
 and min(program) in ('boys','girls','coed') then min(program) end from sides
$$;
revoke all on function basketball_private.game_program(jsonb) from public,anon,authenticated;
alter table public.live_scoreboards add column program text;
create or replace function public.refresh_live_scoreboard()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if coalesce(new.state->>'sport','basketball') in ('basketball','soccer') and new.state->>'libraryStatus'='trash' then
    delete from public.live_scoreboards where id=new.id;
    return new;
  end if;
  insert into public.live_scoreboards
  (id,home,away,home_score,away_score,period,seconds,running,started_at,home_color,away_color,clock_mode,logos,program,updated_at)
  values (
    new.id,
    coalesce(nullif(new.state->'teamBrands'->'home'->>'shortName',''),nullif(new.state->'teamBrands'->'home'->>'nickname',''),new.state->>'home','HOME'),
    coalesce(nullif(new.state->'teamBrands'->'away'->>'shortName',''),nullif(new.state->'teamBrands'->'away'->>'nickname',''),new.state->>'away','AWAY'),
    coalesce((new.state->'scores'->>'home')::integer,0),
    coalesce((new.state->'scores'->>'away')::integer,0),
    coalesce((new.state->>'period')::integer,1),
    coalesce((new.state->>'seconds')::integer,480),
    coalesce((new.state->>'running')::boolean,false),
    nullif(new.state->>'startedAt','')::bigint,
    new.state->'colors'->>'home',
    new.state->'colors'->>'away',
    case when new.state->>'sport'='soccer' and new.state->>'clockMode'='down' then 'down' else 'up' end,
    jsonb_build_object('home',coalesce(new.state->'logos'->>'home',''),'away',coalesce(new.state->'logos'->>'away','')),
    basketball_private.game_program(new.state),now()
  )
  on conflict (id) do update set
    home=excluded.home, away=excluded.away,
    home_score=excluded.home_score,away_score=excluded.away_score,
    period=excluded.period,seconds=excluded.seconds,
    running=excluded.running,started_at=excluded.started_at,
    home_color=excluded.home_color,away_color=excluded.away_color,
    clock_mode=excluded.clock_mode,logos=excluded.logos,program=excluded.program,updated_at=now();
  return new;
end;
$$;
update public.live_scoreboards s set program=basketball_private.game_program(g.state)
 from public.live_games g where g.id=s.id and basketball_private.game_program(g.state) is not null;
alter table public.media_score_reports add column program text
 check(program is null or (sport='basketball' and game_id is null and program in ('boys','girls','coed')));
grant select(program) on public.media_score_reports to anon,authenticated;
grant insert(program) on public.media_score_reports to authenticated;
create or replace view public.media_daily_games with (security_invoker=true) as
 select g.id,coalesce(src.source,'Fan source') as media_source,g.sport,g.status,g.teams,
        g.home_score,g.away_score,g.scheduled_at,
        (coalesce(g.scheduled_at,g.final_at,g.updated_at) at time zone 'America/Chicago')::date as game_day,
        src.source_school,s.logos,s.program
 from public.game_center_games g
 left join public.media_game_sources src on src.game_id=g.id
 left join public.live_scoreboards s on s.id=g.id;

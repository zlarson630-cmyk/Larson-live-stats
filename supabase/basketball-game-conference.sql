alter table public.game_center_games add column game_conference text;
CREATE OR REPLACE FUNCTION public.project_game_center(game live_games, previous_final timestamp with time zone, changed_at timestamp with time zone)
 RETURNS game_center_games
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with input as (
    select game.state as s, coalesce(game.state->>'sport','basketball') as sport
  ), details as (
    select s, sport,
      case when pg_input_is_valid(s->>'scheduledAt','timestamp with time zone')
        then (s->>'scheduledAt')::timestamptz end as scheduled,
      case when pg_input_is_valid(s->>'finalAt','timestamp with time zone')
        then (s->>'finalAt')::timestamptz end as completed,
      coalesce((s->'scores'->>'home')::integer,0) as home_score,
      coalesce((s->'scores'->>'away')::integer,0) as away_score
    from input
  ), classified as (
    select *, case
      when game.legacy_ref is not null or sport not in ('basketball','soccer','volleyball')
        or s->>'libraryStatus' = 'trash' then null
      when s->>'libraryStatus' = 'completed' or s->>'finished' = 'true' then 'final'
      when sport='basketball' and s->>'libraryStatus'='scheduled' and scheduled is not null then 'upcoming'
      when s->>'liveStarted' = 'true' or s->>'running' = 'true'
        or home_score > 0 or away_score > 0 then 'live'
      when scheduled is not null then 'upcoming'
    end as status
    from details
  )
  select game.id, sport, status,
    (select jsonb_object_agg(side, jsonb_strip_nulls(jsonb_build_object(
       'name', left(coalesce(nullif(s->>side,''), initcap(side)),100),
       'conference', left(s->'teamBrands'->side->>'conference',80),
       'association', left(s->'teamBrands'->side->>'association',80)
    ))) from unnest(array['home','away']) as side),
    home_score, away_score, coalesce((s->>'period')::integer,1),
    scheduled, case when status = 'final' then coalesce(completed, previous_final, changed_at) end, changed_at,
    case when sport='basketball' and game.state->>'scheduleKey' ~ '^basketball-(nic10-(bv|gv)|jefferson-boys-varsity-nic10)-[0-9]{4}-[0-9]{2}-[0-9]{2}($|-)' then 'NIC-10' end
  from classified;
$function$
;
CREATE OR REPLACE FUNCTION public.sync_game_center()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  entry public.game_center_games;
begin
  entry := public.project_game_center(new, (select final_at from public.game_center_games where id=new.id), now());
  if entry.status is null then
    delete from public.game_center_games where id=new.id;
  else
    insert into public.game_center_games select entry.*
    on conflict (id) do update set
      sport=excluded.sport, status=excluded.status, teams=excluded.teams,
      home_score=excluded.home_score, away_score=excluded.away_score, period=excluded.period,
      scheduled_at=excluded.scheduled_at, final_at=excluded.final_at, updated_at=excluded.updated_at, game_conference=excluded.game_conference;
  end if;
  return new;
end;
$function$
;
update public.game_center_games as g set game_conference='NIC-10' from public.live_games game where g.id=game.id and g.sport='basketball' and game.state->>'scheduleKey' ~ '^basketball-(nic10-(bv|gv)|jefferson-boys-varsity-nic10)-[0-9]{4}-[0-9]{2}-[0-9]{2}($|-)';
create or replace view public.media_daily_games with (security_invoker=true) as
 SELECT g.id,
    COALESCE(src.source, 'Fan source'::text) AS media_source,
    g.sport,
    g.status,
    g.teams,
    g.home_score,
    g.away_score,
    g.scheduled_at,
    (COALESCE(g.scheduled_at, g.final_at, g.updated_at) AT TIME ZONE 'America/Chicago'::text)::date AS game_day,
    src.source_school,
    s.logos,
    s.program,
    s.game_level,
    g.game_conference
   FROM game_center_games g
     LEFT JOIN media_game_sources src ON src.game_id = g.id
     LEFT JOIN live_scoreboards s ON s.id = g.id;
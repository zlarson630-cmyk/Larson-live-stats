create or replace function public.project_game_center(game public.live_games, previous_final timestamptz, changed_at timestamptz)
returns public.game_center_games
language sql stable set search_path = ''
as $$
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
    scheduled, case when status = 'final' then coalesce(completed, previous_final, changed_at) end, changed_at
  from classified;
$$;
revoke execute on function public.project_game_center(public.live_games,timestamptz,timestamptz) from public, anon, authenticated;


create function public.return_basketball_to_schedule(game_code text, seen_version jsonb, tip_time timestamptz default null)
returns void language plpgsql security definer set search_path='' as $$
declare g public.live_games; tip text; seconds_left integer; now_ms bigint;
begin
 select * into g from public.live_games where id=game_code and auth.uid() is not null
 and (owner_id=auth.uid() or scorer_email=basketball_private.scorer_email())
 and coalesce(state->>'sport','basketball')='basketball' for update;
 if not found then raise exception 'Scorer access required.'; end if;
 if coalesce(g.state->>'libraryStatus','active')<>'active' or g.state->>'finished'='true'
 then raise exception 'Only an active game can return to the schedule.'; end if;
 if g.state->'version' is distinct from seen_version then raise exception 'The game changed. Refresh and try again.'; end if;
 tip:=coalesce(nullif(g.state->>'scheduledAt',''),to_char(tip_time at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
 if tip is null or not pg_input_is_valid(tip,'timestamp with time zone') then raise exception 'Choose a scheduled tip time.'; end if;
 now_ms:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
 seconds_left:=coalesce((g.state->>'seconds')::integer,480);
 if g.state->>'running'='true' and g.state->>'startedAt' is not null then
  seconds_left:=greatest(0,seconds_left-greatest(0,now_ms-(g.state->>'startedAt')::bigint)/1000);
 end if;
 update public.live_games set state=g.state || jsonb_build_object('libraryStatus','scheduled','scheduledAt',tip,
 'liveStarted',false,'running',false,'startedAt',null,'seconds',seconds_left,
 'version',greatest(now_ms,coalesce((g.state->>'version')::bigint,0)+1)) where id=g.id;
end $$;
revoke all on function public.return_basketball_to_schedule(text,jsonb,timestamptz) from public,anon;
grant execute on function public.return_basketball_to_schedule(text,jsonb,timestamptz) to authenticated;

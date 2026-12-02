create or replace view public.media_daily_games with (security_invoker=true) as
 select g.id,coalesce(src.source,'Fan source') as media_source,g.sport,g.status,g.teams,
        g.home_score,g.away_score,g.scheduled_at,
        (coalesce(g.scheduled_at,g.final_at,g.updated_at) at time zone 'America/Chicago')::date as game_day,
        src.source_school,s.logos
 from public.game_center_games g
 left join public.media_game_sources src on src.game_id=g.id
 left join public.live_scoreboards s on s.id=g.id;

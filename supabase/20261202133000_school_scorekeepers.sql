-- Each row grants official reporting for one participating school.
alter table public.official_scorekeepers add column school text not null check (school=btrim(school) and length(school) between 1 and 80),
 drop constraint official_scorekeepers_pkey, add primary key(user_id,school);
alter table public.media_score_reports add column source_school text;
alter table public.media_game_sources add column source_school text;
grant select(source_school) on public.media_score_reports to anon,authenticated;
create function public.reporting_school(home_name text,away_name text) returns text
 language sql stable security invoker set search_path='' as $$
 select school from public.official_scorekeepers
 where user_id=auth.uid() and lower(school) in (lower(trim(home_name)),lower(trim(away_name)))
 order by (lower(school)=lower(trim(home_name))) desc, school limit 1
$$;
revoke all on function public.reporting_school(text,text) from public;
grant execute on function public.reporting_school(text,text) to authenticated;
create or replace function public.label_score_report() returns trigger language plpgsql security invoker set search_path='' as $$
declare g public.game_center_games;
begin
 if new.game_id is not null then
  select * into strict g from public.game_center_games where id=new.game_id;
  new.game_day:=(coalesce(g.scheduled_at,g.final_at,g.updated_at) at time zone 'America/Chicago')::date;
  new.sport:=g.sport;new.away:=g.teams#>>'{away,name}';new.home:=g.teams#>>'{home,name}';
 end if;
 if new.game_day>(now() at time zone 'America/Chicago')::date then raise exception 'Choose today or an earlier game date.';end if;
 new.source_school:=public.reporting_school(new.home,new.away);
 new.source:=case when new.source_school is null then 'Fan source' else 'Official scorekeeper' end;
 return new;
end $$;
create or replace function basketball_private.stamp_media_source() returns trigger
 language plpgsql security definer set search_path='' as $$
declare school text;
begin
 if tg_op='UPDATE' then
  if new.home_score=old.home_score and new.away_score=old.away_score and new.status=old.status and new.teams=old.teams then
   return new;
  end if;
 end if;
 school:=public.reporting_school(new.teams#>>'{home,name}',new.teams#>>'{away,name}');
 insert into public.media_game_sources(game_id,source,source_school)
 values(new.id,case when school is null then 'Fan source' else 'Official scorekeeper' end,school)
 on conflict(game_id) do update set source=excluded.source,source_school=excluded.source_school;
 return new;
end $$;
create or replace view public.media_daily_games with(security_invoker=true) as
 select id,coalesce(src.source,'Fan source') as media_source,sport,status,teams,home_score,away_score,scheduled_at,
 (coalesce(scheduled_at,final_at,updated_at) at time zone 'America/Chicago')::date as game_day,src.source_school
 from public.game_center_games left join public.media_game_sources src on src.game_id=id;
grant select on public.media_daily_games to anon,authenticated;

-- Administrators grant the official reporting role from the Supabase Table Editor.
create table public.official_scorekeepers (
 user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.official_scorekeepers enable row level security;
revoke all on public.official_scorekeepers from public, anon, authenticated;
grant select on public.official_scorekeepers to authenticated;
create policy own_designation on public.official_scorekeepers for select to authenticated using(user_id=(select auth.uid()));

create table public.media_score_reports (
 id uuid primary key default gen_random_uuid(),
 reporter uuid not null default auth.uid() references auth.users(id) on delete cascade,
 game_id text references public.game_center_games(id) on delete cascade,
 game_day date not null,
 sport text not null check(sport in ('basketball','soccer','volleyball')),
 away text not null check(length(trim(away)) between 1 and 80),
 home text not null check(length(trim(home)) between 1 and 80),
 away_score integer not null check(away_score between 0 and 999),
 home_score integer not null check(home_score between 0 and 999),
 source text not null check(source in ('Fan source','Official scorekeeper')),
 reported_at timestamptz not null default now()
);
alter table public.media_score_reports enable row level security;
revoke all on public.media_score_reports from public,anon,authenticated;
grant select(id,game_id,game_day,sport,away,home,away_score,home_score,source,reported_at) on public.media_score_reports to anon,authenticated;
grant insert(game_id,game_day,sport,away,home,away_score,home_score) on public.media_score_reports to authenticated;
create policy read_reports on public.media_score_reports for select to anon,authenticated using(true);
create policy submit_reports on public.media_score_reports for insert to authenticated with check(reporter=(select auth.uid()));
create function public.label_score_report() returns trigger language plpgsql security invoker set search_path='' as $$
declare g public.game_center_games;
begin
 new.source:=case when exists(select from public.official_scorekeepers where user_id=auth.uid()) then 'Official scorekeeper' else 'Fan source' end;
 if new.game_id is not null then
  select * into strict g from public.game_center_games where id=new.game_id;
  new.game_day:=(coalesce(g.scheduled_at,g.final_at,g.updated_at) at time zone 'America/Chicago')::date;
  new.sport:=g.sport;new.away:=g.teams#>>'{away,name}';new.home:=g.teams#>>'{home,name}';
 end if;
 if new.game_day>(now() at time zone 'America/Chicago')::date then raise exception 'Choose today or an earlier game date.';end if;
 return new;
end $$;
create trigger assign_report_source before insert on public.media_score_reports for each row execute function public.label_score_report();
create index media_report_day on public.media_score_reports(game_day,reported_at desc);
-- Store the role of the account recording the score. Setup and assignment edits do not change it.
create table public.media_game_sources (
 game_id text primary key references public.game_center_games(id) on delete cascade,
 source text not null
);
alter table public.media_game_sources enable row level security;
revoke all on public.media_game_sources from public,anon,authenticated;
grant select on public.media_game_sources to anon,authenticated;
create policy public_source on public.media_game_sources for select using(true);
create function basketball_private.stamp_media_source() returns trigger
 language plpgsql security definer set search_path='' as $$
declare actor uuid;
begin
 if tg_op='UPDATE' then
  if new.home_score=old.home_score and new.away_score=old.away_score and new.status=old.status then
   return new;
  end if;
 end if;
 actor:=auth.uid();
 insert into public.media_game_sources(game_id,source) values(new.id,case when exists(select from public.official_scorekeepers where user_id=actor)
  then 'Official scorekeeper' else 'Fan source' end) on conflict(game_id) do update set source=excluded.source;
 return new;
end $$;
revoke all on function basketball_private.stamp_media_source() from public,anon,authenticated;
create trigger stamp_media_source after insert or update on public.game_center_games
 for each row execute function basketball_private.stamp_media_source();
create view public.media_daily_games with(security_invoker=true) as
 select id,coalesce(src.source,'Fan source') as media_source,sport,status,teams,home_score,away_score,scheduled_at,
 (coalesce(scheduled_at,final_at,updated_at) at time zone 'America/Chicago')::date as game_day
 from public.game_center_games left join public.media_game_sources src on src.game_id=id;
grant select on public.media_daily_games to anon,authenticated;

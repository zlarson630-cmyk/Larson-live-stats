-- Fan snapshots are not game state, official results, play-by-play, or standings inputs.
create table public.fan_score_checkpoints (
 id uuid primary key default gen_random_uuid(),
 game_id text not null references public.game_center_games(id) on delete cascade,
 reporter uuid not null default auth.uid() references auth.users(id) on delete cascade,
 stage text not null check(stage in ('Q1','Q2','Half','Q3','Q4','OT')),
 away_score integer not null check(away_score between 0 and 299),
 home_score integer not null check(home_score between 0 and 299),
 reported_at timestamptz not null default now()
);
create index fan_checkpoint_latest on public.fan_score_checkpoints(game_id,reported_at desc,id desc);
-- Bound rapid repeated writes by one account, including simultaneous requests.
create unique index fan_checkpoint_rate on public.fan_score_checkpoints(reporter,
 floor(extract(epoch from (reported_at at time zone 'UTC')) / 15));
alter table public.fan_score_checkpoints enable row level security;
revoke all on public.fan_score_checkpoints from public,anon,authenticated;
grant select(id,game_id,stage,away_score,home_score,reported_at) on public.fan_score_checkpoints to anon,authenticated;
grant insert(game_id,stage,away_score,home_score) on public.fan_score_checkpoints to authenticated;
create policy public_checkpoint_read on public.fan_score_checkpoints for select to anon,authenticated using(true);
create policy authenticated_checkpoint_insert on public.fan_score_checkpoints for insert to authenticated with check (
 reporter=(select auth.uid()) and not coalesce((select auth.jwt()->>'is_anonymous')='true',false)
 and exists (
  select 1 from public.game_center_games g
  where g.id=game_id and g.sport='basketball'
  and ((g.status='upcoming' and g.scheduled_at between now()-interval '12 hours' and now()+interval '45 minutes')
   or (g.status='live' and g.updated_at>=now()-interval '12 hours'))
 )
);
create view public.latest_fan_score_checkpoints with(security_invoker=true) as
 select distinct on (c.game_id) c.id,c.game_id,c.stage,c.away_score,c.home_score,c.reported_at
 from public.fan_score_checkpoints c
 join public.game_center_games g on g.id=c.game_id
 where g.status in ('upcoming','live') and g.sport='basketball'
 order by c.game_id,c.reported_at desc,c.id desc;
revoke all on public.latest_fan_score_checkpoints from public,anon,authenticated;
grant select on public.latest_fan_score_checkpoints to anon,authenticated;

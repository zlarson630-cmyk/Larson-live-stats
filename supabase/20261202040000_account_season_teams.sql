create table public.account_season_teams (
 owner_id uuid not null references auth.users(id) on delete cascade,
 team_key text not null check(length(team_key) between 1 and 500),
 name text not null check(length(trim(name)) between 1 and 100),
 sport text not null, season text not null, program text not null, level text not null,
 brand_id text,
 primary key(owner_id,team_key)
);
alter table public.account_season_teams enable row level security;
revoke all on public.account_season_teams from public, anon, authenticated;
grant select, insert, update on public.account_season_teams to authenticated;
create policy "Owner manages season teams" on public.account_season_teams for all to authenticated
 using(owner_id=(select auth.uid())) with check(owner_id=(select auth.uid()));

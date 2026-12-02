create table public.removed_profile_teams (
  owner_id uuid not null references auth.users(id) on delete cascade,
  team_key text not null check (length(team_key) > 0),
  primary key (owner_id, team_key)
);
alter table public.removed_profile_teams enable row level security;
revoke all on public.removed_profile_teams from public, anon, authenticated;
grant select, insert, delete on public.removed_profile_teams to authenticated;
create policy "Manage own removed teams" on public.removed_profile_teams
  for all to authenticated using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

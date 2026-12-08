-- One atomic, director-owned setup per league. Score reporting has its own lifecycle.
create function public.lls_valid_team_names(names text[]) returns boolean
language sql immutable set search_path = '' as $$
  select cardinality(names) <= 200
    and coalesce(array_ndims(names), 1) = 1
    and not exists (select from unnest(names) n where n is null or n <> btrim(n) or length(n) not between 1 and 100)
    and cardinality(names) = (select count(distinct lower(n)) from unnest(names) n)
$$;
create table public.league_setups (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (name = btrim(name) and length(name) between 1 and 120),
  conference text not null default '' check (length(conference) <= 160),
  teams text[] not null default '{}' check (public.lls_valid_team_names(teams)),
  logo text check (length(logo) <= 400000 and logo ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$'),
  revision integer not null default 1 check (revision > 0)
);
create index league_setups_owner_idx on public.league_setups(owner_id);
alter table public.league_setups enable row level security;
revoke all on public.league_setups from public, anon, authenticated;
grant select on public.league_setups to authenticated;
grant insert(id,name,conference,teams,logo), update(name,conference,teams,logo,revision) on public.league_setups to authenticated;
create policy director_reads on public.league_setups for select to authenticated using(owner_id=(select auth.uid()));
create policy director_creates on public.league_setups for insert to authenticated with check(owner_id=(select auth.uid()));
create policy director_edits on public.league_setups for update to authenticated using(owner_id=(select auth.uid())) with check(owner_id=(select auth.uid()));

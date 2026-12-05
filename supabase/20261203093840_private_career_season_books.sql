-- Private season/career books. Owner preview only; never writes live_games or public projections.
-- Generated with `supabase migration new private_career_season_books`.
begin;

create function basketball_private.book_normalize(value text) returns text
language sql immutable set search_path='' as $$
 select lower(regexp_replace(btrim(coalesce(value,'')), '[[:space:]]+', ' ', 'g'))
$$;
create function basketball_private.book_jersey(value text) returns text
language sql immutable set search_path='' as $$
 select case when btrim(coalesce(value,'')) ~ '^[0-9]{1,2}$'
 then regexp_replace(btrim(value),'^0([1-9])$','\1') end
$$;
create function basketball_private.book_check_owner(account_id uuid) returns void
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or account_id is distinct from auth.uid() or public.has_season_preview() is not true then
  raise exception 'Owner preview access required.' using errcode='42501';
 end if;
end $$;
create function basketball_private.book_check_season(team_season text) returns text[]
language plpgsql immutable set search_path='' as $$
declare p text[]:=string_to_array(team_season,'|'); start_year int;
begin
 if team_season is null or length(team_season)>200 or cardinality(p)<>4
 or p[1]<>basketball_private.book_normalize(p[1]) or length(p[1]) not between 1 and 100
 or p[2]<>basketball_private.book_normalize(p[2]) or length(p[2]) not between 1 and 40
 or p[4]<>basketball_private.book_normalize(p[4]) or length(p[4]) not between 1 and 40
 or p[3] !~ '^[0-9]{4}–[0-9]{2}$' then raise exception 'Choose a valid school, program, season and level.'; end if;
 start_year:=substring(p[3],1,4)::int;
 if start_year not between 1900 and 2200 or right(p[3],2)<>right((start_year+1)::text,2) then
  raise exception 'Choose a valid season year.';
 end if;
 return p;
end $$;
create function basketball_private.book_check_stats(input_stats jsonb, max_value bigint default 999) returns void
language plpgsql immutable set search_path='' as $$
declare field text; value jsonb;
begin
 if input_stats is null or jsonb_typeof(input_stats)<>'object' then raise exception 'Stats must contain named whole-number totals.'; end if;
 for field,value in select * from jsonb_each(input_stats) loop
  if field<>all(array['pts','pf','fgm','fga','tm','ftm','reb','ast','stl','blk','to'])
   or jsonb_typeof(value)<>'number' or value::text !~ '^[0-9]+$' or (value::text)::numeric>max_value then
   raise exception 'Enter valid whole-number totals; leave unknown stats blank.';
  end if;
 end loop;
 if input_stats ? 'fgm' and input_stats ? 'fga' and (input_stats->>'fgm')::numeric>(input_stats->>'fga')::numeric
 or input_stats ? 'tm' and input_stats ? 'fgm' and (input_stats->>'tm')::numeric>(input_stats->>'fgm')::numeric then
  raise exception 'Check the shooting totals.';
 end if;
end $$;

create table public.basketball_players (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users on delete cascade,
 school text not null, program text not null, name text not null check(length(btrim(name)) between 1 and 100),
 first_season integer not null check(first_season between 1900 and 2200),
 graduation_year integer check(graduation_year between 1900 and 2205), version integer not null default 1 check(version>0),
 unique(owner_id,id), check(school=basketball_private.book_normalize(school) and length(school) between 1 and 100),
 check(program=basketball_private.book_normalize(program) and length(program) between 1 and 40)
);
create table public.basketball_player_seasons (
 owner_id uuid not null, season_key text not null, player_id uuid not null,
 name text not null check(length(btrim(name)) between 1 and 100), number text,
 version integer not null default 1 check(version>0),
 primary key(owner_id,season_key,player_id),
 foreign key(owner_id,player_id) references public.basketball_players(owner_id,id) on delete cascade,
 check(number is null or number=basketball_private.book_jersey(number))
);
create unique index basketball_player_season_number on public.basketball_player_seasons(owner_id,season_key,number) where number is not null;
create table public.basketball_season_imports (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null, season_key text not null, player_id uuid not null,
 totals jsonb not null, expected_games integer check(expected_games between 0 and 200),
 source text not null check(length(btrim(source)) between 1 and 1000), verified boolean not null default false,
 version integer not null default 1 check(version>0), unique(owner_id,season_key,player_id),
 foreign key(owner_id,season_key,player_id) references public.basketball_player_seasons(owner_id,season_key,player_id) on delete cascade
);
create table public.basketball_season_reconciliations (
 owner_id uuid not null, season_key text not null, player_id uuid not null, metric text not null,
 import_version integer not null, game_revision text not null, verified_at timestamptz not null default now(),
 primary key(owner_id,season_key,player_id,metric),
 foreign key(owner_id,season_key,player_id) references public.basketball_player_seasons(owner_id,season_key,player_id) on delete cascade
);
create table public.basketball_school_records (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users on delete cascade,
 school text not null, program text not null, level text not null,
 scope text not null check(scope in ('game','season','career')), metric text not null,
 holder text not null check(length(btrim(holder)) between 1 and 100),
 period text not null check(length(btrim(period)) between 1 and 100),
 source text not null check(length(btrim(source)) between 1 and 1000),
 verified boolean not null default false, value numeric not null check(value>=0 and value<=1000000000),
 version integer not null default 1 check(version>0),
 check(metric in ('pts','reb','ast','tm','stl','blk','games','ppg')),
 check(metric<>'ppg' or scope='season'), check(metric<>'games' or scope<>'game'),
 check(metric='ppg' or value=trunc(value))
);
create index basketball_school_records_scope on public.basketball_school_records(owner_id,school,program,level);
create table basketball_private.season_book_audit (
 id bigint generated always as identity primary key, owner_id uuid not null,
 entity text not null, entity_key text not null, before_row jsonb, after_row jsonb,
 changed_by uuid not null, changed_at timestamptz not null default now()
);
alter table basketball_private.season_book_audit enable row level security;
revoke all on basketball_private.season_book_audit from public,anon,authenticated;
create function basketball_private.book_audit(entity_name text,row_key text,old_row jsonb,new_row jsonb) returns void
language sql volatile security definer set search_path='' as $$
 insert into basketball_private.season_book_audit(owner_id,entity,entity_key,before_row,after_row,changed_by)
 values(auth.uid(),entity_name,row_key,old_row,new_row,auth.uid())
$$;

do $$ declare tab text; begin
 foreach tab in array array['basketball_players','basketball_player_seasons','basketball_season_imports','basketball_season_reconciliations','basketball_school_records'] loop
  execute format('alter table public.%I enable row level security',tab);
  execute format('revoke all on public.%I from public,anon,authenticated',tab);
  execute format('grant select on public.%I to authenticated',tab);
  execute format('create policy owner_preview_read on public.%I for select to authenticated using (owner_id=auth.uid() and public.has_season_preview())',tab);
 end loop;
end $$;

alter table public.basketball_season_entries add column live_game_id text;
-- No ON DELETE SET NULL: a retired live final must never turn its supplement into another game.
drop index public.season_entry_match;
create unique index season_entry_match on public.basketball_season_entries(owner_id,season_key,game_day,lower(trim(opponent))) where live_game_id is null;
create unique index season_entry_live_match on public.basketball_season_entries(owner_id,season_key,live_game_id) where live_game_id is not null;
-- New writes go through validation + compare-and-swap. Retain all existing data and SELECT policy.
revoke insert,update on public.basketball_season_entries from authenticated;
revoke insert(owner_id,season_key,game_day,opponent,points,opponent_points,players),update(game_day,opponent,points,opponent_points,players,version) on public.basketball_season_entries from authenticated;

create function public.save_basketball_player(player_data jsonb,expected_version integer default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare old_row public.basketball_players; saved public.basketball_players; target uuid; own uuid:=auth.uid(); school_name text; program_name text; player_name text; first_year int; grad int;
begin
 perform basketball_private.book_check_owner(own);
 if jsonb_typeof(player_data)<>'object' then raise exception 'Player information is required.'; end if;
 school_name:=basketball_private.book_normalize(player_data->>'school'); program_name:=basketball_private.book_normalize(player_data->>'program');
 player_name:=btrim(player_data->>'name'); first_year:=(player_data->>'first_season')::int; grad:=nullif(player_data->>'graduation_year','')::int;
 if length(school_name) not between 1 and 100 or length(program_name) not between 1 and 40 or player_name is null or length(player_name) not between 1 and 100
 or first_year is null or first_year not between 1900 and 2200 or (grad is not null and (grad<first_year or grad>2205)) then raise exception 'Enter the player name and first season.'; end if;
 target:=nullif(player_data->>'id','')::uuid;
 if target is null then
  if expected_version is not null then raise exception 'This player changed. Reload before editing.' using errcode='40001'; end if;
  insert into public.basketball_players(owner_id,school,program,name,first_season,graduation_year) values(own,school_name,program_name,player_name,first_year,grad) returning * into saved;
 else
  select * into old_row from public.basketball_players where id=target and owner_id=own for update;
  if not found then raise exception 'Player access required.' using errcode='42501'; end if;
  if expected_version is distinct from old_row.version then raise exception 'This player changed. Reload before editing.' using errcode='40001'; end if;
  if (old_row.school,old_row.program) is distinct from (school_name,program_name) then raise exception 'A career profile cannot change school or program.'; end if;
  update public.basketball_players set name=player_name,first_season=first_year,graduation_year=grad,version=version+1 where id=target returning * into saved;
 end if;
 perform basketball_private.book_audit('player',saved.id::text,case when old_row.id is not null then to_jsonb(old_row) end,to_jsonb(saved));
 return to_jsonb(saved);
end $$;

create function public.save_basketball_player_season(link_data jsonb,expected_version integer default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare old_row public.basketball_player_seasons; saved public.basketball_player_seasons; player public.basketball_players; own uuid:=auth.uid(); k text:=link_data->>'season_key'; p text[]; target uuid; nm text; jersey text;
begin
 perform basketball_private.book_check_owner(own); p:=basketball_private.book_check_season(k);
 target:=(link_data->>'player_id')::uuid; nm:=btrim(link_data->>'name'); jersey:=basketball_private.book_jersey(link_data->>'number');
 if nm is null or length(nm) not between 1 and 100 or (nullif(btrim(link_data->>'number'),'') is not null and jersey is null) then raise exception 'Enter a roster name and valid jersey number.'; end if;
 select * into player from public.basketball_players where id=target and owner_id=own;
 if not found or player.school<>p[1] or player.program<>p[2] then raise exception 'Choose a player in this school and program.' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended(own::text||'|'||k,0));
 select * into old_row from public.basketball_player_seasons where owner_id=own and season_key=k and player_id=target for update;
 if found then
  if expected_version is distinct from old_row.version then raise exception 'This roster link changed. Reload before editing.' using errcode='40001'; end if;
  update public.basketball_player_seasons set name=nm,number=jersey,version=version+1 where owner_id=own and season_key=k and player_id=target returning * into saved;
 else
  if expected_version is not null then raise exception 'This roster link changed. Reload before editing.' using errcode='40001'; end if;
  insert into public.basketball_player_seasons(owner_id,season_key,player_id,name,number) values(own,k,target,nm,jersey) returning * into saved;
 end if;
 perform basketball_private.book_audit('membership',k||'|'||target::text,case when old_row.player_id is not null then to_jsonb(old_row) end,to_jsonb(saved));
 return to_jsonb(saved);
end $$;

create function public.save_basketball_season_import(import_data jsonb,expected_version integer default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare old_row public.basketball_season_imports; saved public.basketball_season_imports; own uuid:=auth.uid(); k text:=import_data->>'season_key'; target uuid; wanted uuid; t jsonb:=import_data->'totals'; n int; src text; confirmed boolean;
begin
 perform basketball_private.book_check_owner(own); perform basketball_private.book_check_season(k);
 target:=(import_data->>'player_id')::uuid; wanted:=nullif(import_data->>'id','')::uuid; n:=nullif(import_data->>'expected_games','')::int; src:=btrim(import_data->>'source'); confirmed:=coalesce((import_data->>'verified')::boolean,false);
 perform basketball_private.book_check_stats(t,1000000000);
 if t='{}'::jsonb or src is null or length(src) not between 1 and 1000 or (n is not null and n not between 0 and 200) then raise exception 'Enter totals and their source. Expected games must be 0 to 200.'; end if;
 if not exists(select from public.basketball_player_seasons where owner_id=own and season_key=k and player_id=target) then raise exception 'Link the player to this season first.' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended(own::text||'|'||k,0));
 select * into old_row from public.basketball_season_imports where owner_id=own and season_key=k and player_id=target for update;
 if found then
  if wanted is distinct from old_row.id or expected_version is distinct from old_row.version then raise exception 'This season import changed. Reload before editing.' using errcode='40001'; end if;
  update public.basketball_season_imports set totals=t,expected_games=n,source=src,verified=confirmed,version=version+1 where id=old_row.id returning * into saved;
 else
  if wanted is not null or expected_version is not null then raise exception 'This season import changed. Reload before editing.' using errcode='40001'; end if;
  insert into public.basketball_season_imports(owner_id,season_key,player_id,totals,expected_games,source,verified) values(own,k,target,t,n,src,confirmed) returning * into saved;
 end if;
 -- Retain reconciliation rows as evidence; import_version makes prior approvals stale.
 perform basketball_private.book_audit('season_import',saved.id::text,case when old_row.id is not null then to_jsonb(old_row) end,to_jsonb(saved));
 return to_jsonb(saved);
end $$;

-- Normalize live coverage before any fill-only merge. Observed partial values stay incomplete.
create function basketball_private.book_live_lines(game jsonb) returns jsonb
language plpgsql immutable set search_path='' as $$
declare p jsonb; output jsonb:='[]'; stats jsonb; coverage jsonb; field text; tracked boolean;
 full_mode boolean:=coalesce(game->>'mode','streamlined') in ('full','fullchart');
 basic_mode boolean:=coalesce(game->>'mode','streamlined')='basic' and coalesce((game->>'phone')::boolean,false)=false;
 partial_mode boolean:=coalesce((game->>'partial')::boolean,false); raw jsonb; good boolean;
begin
 for p in select value from jsonb_array_elements(coalesce(game->'players','[]')) loop
  stats:='{}'; coverage:='{}';
  foreach field in array array['pts','pf','fgm','fga','tm','ftm','reb','ast','stl','blk','to'] loop
   tracked:=case when field in ('pts','pf','fgm','tm','ftm') then not basic_mode
    when field='fga' then not basic_mode and not partial_mode and (full_mode or coalesce((game->>'attempts')::boolean,false))
    else not basic_mode and full_mode and not partial_mode end;
   raw:=p->'stats'->field;
   good:=coalesce(jsonb_typeof(raw)='number' and raw::text ~ '^[0-9]+$' and (raw::text)::numeric<=9007199254740991,false);
   if good then stats:=stats||jsonb_build_object(field,raw); coverage:=coverage||jsonb_build_object(field,tracked);
   elsif tracked then stats:=stats||jsonb_build_object(field,0); coverage:=coverage||jsonb_build_object(field,true); end if;
  end loop;
  output:=output||jsonb_build_array(p||jsonb_build_object('stats',stats,'coverage',coverage));
 end loop;
 return output;
end $$;

create function basketball_private.book_player_id(account_id uuid,team_season text,line jsonb,is_live boolean) returns uuid
language plpgsql stable set search_path='' as $$
declare answer uuid; matches int; jersey text:=basketball_private.book_jersey(line->>'number'); nm text:=basketball_private.book_normalize(line->>'name');
begin
 if nullif(line->>'player_id','') is not null then
  select player_id into answer from public.basketball_player_seasons where owner_id=account_id and season_key=team_season and player_id::text=line->>'player_id';
  return answer;
 end if;
 if is_live then
  if jersey is null then return null; end if;
  select count(*),min(player_id::text)::uuid into matches,answer from public.basketball_player_seasons
   where owner_id=account_id and season_key=team_season and number=jersey and (nm='' or basketball_private.book_normalize(name)=nm);
 else
  if nm='' then return null; end if;
  select count(*),min(player_id::text)::uuid into matches,answer from public.basketball_player_seasons
   where owner_id=account_id and season_key=team_season and basketball_private.book_normalize(name)=nm;
 end if;
 if matches<>1 then return null; end if;
 return answer;
end $$;

create function basketball_private.book_season_snapshot(account_id uuid,team_season text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare live_book jsonb; finals jsonb; manual jsonb; members jsonb; revision text;
begin
 perform basketball_private.book_check_owner(account_id); perform basketball_private.book_check_season(team_season);
 live_book:=public.read_basketball_season(account_id,team_season);
 select coalesce(jsonb_agg(value order by value->>'id',value::text),'[]') into finals from jsonb_array_elements(live_book->'games');
 select coalesce(jsonb_agg(to_jsonb(e) order by e.id),'[]') into manual from public.basketball_season_entries e where owner_id=account_id and season_key=team_season;
 select coalesce(jsonb_agg(to_jsonb(m) order by m.player_id),'[]') into members from public.basketball_player_seasons m where owner_id=account_id and season_key=team_season;
 revision:=md5(jsonb_build_object('season_key',team_season,'finals',finals,'manual',manual,'memberships',members)::text);
 return jsonb_build_object('season_key',team_season,'roster',live_book->'roster','finals',finals,'manual',manual,'game_revision',revision);
end $$;

create function public.read_basketball_career_book(account_id uuid,team_season text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare p text[]; k text; seasons jsonb:='[]'; players jsonb; memberships jsonb; imports jsonb; reconciliations jsonb; records jsonb;
begin
 perform basketball_private.book_check_owner(account_id); p:=basketball_private.book_check_season(team_season);
 for k in select season_key from (
  select team_season as season_key
  union select x.season_key from public.basketball_player_seasons x where x.owner_id=account_id
  union select x.season_key from public.basketball_season_entries x where x.owner_id=account_id
  union select x.season_key from public.basketball_season_imports x where x.owner_id=account_id
 ) all_keys where split_part(season_key,'|',1)=p[1] and split_part(season_key,'|',2)=p[2] and split_part(season_key,'|',4)=p[4] order by season_key loop
  seasons:=seasons||jsonb_build_array(basketball_private.book_season_snapshot(account_id,k));
 end loop;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.name,x.id),'[]') into players from public.basketball_players x where x.owner_id=account_id and x.school=p[1] and x.program=p[2];
 select coalesce(jsonb_agg(to_jsonb(x) order by x.season_key,x.player_id),'[]') into memberships from public.basketball_player_seasons x where x.owner_id=account_id and split_part(x.season_key,'|',1)=p[1] and split_part(x.season_key,'|',2)=p[2] and split_part(x.season_key,'|',4)=p[4];
 select coalesce(jsonb_agg(to_jsonb(x) order by x.season_key,x.player_id),'[]') into imports from public.basketball_season_imports x where x.owner_id=account_id and split_part(x.season_key,'|',1)=p[1] and split_part(x.season_key,'|',2)=p[2] and split_part(x.season_key,'|',4)=p[4];
 select coalesce(jsonb_agg(to_jsonb(x) order by x.season_key,x.player_id,x.metric),'[]') into reconciliations from public.basketball_season_reconciliations x where x.owner_id=account_id and split_part(x.season_key,'|',1)=p[1] and split_part(x.season_key,'|',2)=p[2] and split_part(x.season_key,'|',4)=p[4];
 select coalesce(jsonb_agg(to_jsonb(x) order by x.scope,x.metric,x.value desc,x.id),'[]') into records from public.basketball_school_records x where x.owner_id=account_id and x.school=p[1] and x.program=p[2] and x.level=p[4];
 return jsonb_build_object('players',players,'memberships',memberships,'imports',imports,'reconciliations',reconciliations,'records',records,'seasons',seasons,
  'active_season_year',extract(year from (current_timestamp at time zone 'America/Chicago') - interval '6 months')::integer);
end $$;

-- Legacy rows can contain incomplete values. Preserve the raw row and normalize only its view.
create function basketball_private.book_manual_line(input_line jsonb) returns jsonb
language plpgsql immutable set search_path='' as $$
declare stats jsonb:='{}'; coverage jsonb:='{}'; field text; raw jsonb; good boolean; dnp boolean:=input_line->'dnp'='true'::jsonb; conflict boolean:=false;
begin
 foreach field in array array['pts','pf','fgm','fga','tm','ftm','reb','ast','stl','blk','to'] loop
  raw:=input_line->'stats'->field;
  good:=coalesce(jsonb_typeof(raw)='number' and raw::text ~ '^[0-9]+$' and (raw::text)::numeric<=9007199254740991,false);
  if good then
   stats:=stats||jsonb_build_object(field,raw); coverage:=coverage||jsonb_build_object(field,true);
   if dnp and (raw::text)::numeric>0 then conflict:=true; end if;
  end if;
 end loop;
 if dnp and not conflict then
  foreach field in array array['pts','pf','fgm','fga','tm','ftm','reb','ast','stl','blk','to'] loop
   stats:=stats||jsonb_build_object(field,0); coverage:=coverage||jsonb_build_object(field,true);
  end loop;
 end if;
 return input_line||jsonb_build_object('stats',stats,'coverage',coverage,'dnp',coalesce(dnp,false),'conflict',conflict);
end $$;

-- Canonical player lines for server-side reconciliation. No aggregate import is added here.
create function basketball_private.book_canonical_games(account_id uuid,team_season text,snapshot jsonb) returns jsonb
language plpgsql stable set search_path='' as $$
declare final jsonb; entry jsonb; line jsonb; supplement jsonb; supplied jsonb; output jsonb:='[]'; lines jsonb; stats jsonb; coverage jsonb;
 field text; pid uuid; jersey text; count_matches int; supplied_matches int; seen text[]:='{}'; pending boolean; supplementary_pid uuid; conflict boolean; dnp boolean;
begin
 for final in select value from jsonb_array_elements(snapshot->'finals') loop
  if (final->>'id')=any(seen) then continue; end if;
  seen:=array_append(seen,final->>'id'); lines:='[]';
  select value into supplement from jsonb_array_elements(snapshot->'manual') where value->>'live_game_id'=final->>'id';
  select exists(select from jsonb_array_elements(snapshot->'manual') m where nullif(m->>'live_game_id','') is null and m->>'game_day'=final->>'game_day' and basketball_private.book_normalize(m->>'opponent')=basketball_private.book_normalize(final->>'opponent')) into pending;
  for line in select value from jsonb_array_elements(basketball_private.book_live_lines(final)) loop
   pid:=basketball_private.book_player_id(account_id,team_season,line,true); jersey:=basketball_private.book_jersey(line->>'number');
   select count(*) into count_matches from jsonb_array_elements(final->'players') p where basketball_private.book_jersey(p->>'number')=jersey;
   conflict:=jersey is not null and count_matches<>1; dnp:=false;
   stats:=line->'stats'; coverage:=line->'coverage';
   select count(*) into supplied_matches from jsonb_array_elements(coalesce(supplement->'players','[]')) p where basketball_private.book_player_id(account_id,team_season,p,false)=pid;
   if supplied_matches>1 then conflict:=true; end if;
   if supplied_matches=1 and pid is not null and not conflict then
    select basketball_private.book_manual_line(value) into supplied from jsonb_array_elements(supplement->'players') p where basketball_private.book_player_id(account_id,team_season,p,false)=pid;
    if supplied->>'conflict'='true' then conflict:=true;
    elsif supplied->>'dnp'='true' and exists(select from jsonb_each(stats) s where (s.value::text)::numeric>0) then conflict:=true;
    else
     dnp:=supplied->>'dnp'='true';
     foreach field in array array['pts','pf','fgm','fga','tm','ftm','reb','ast','stl','blk','to'] loop
      if not (stats ? field) and supplied->'stats' ? field then
       stats:=stats||jsonb_build_object(field,supplied->'stats'->field); coverage:=coverage||jsonb_build_object(field,true);
      end if;
     end loop;
     if dnp then coverage:=supplied->'coverage'; end if;
    end if;
   end if;
   lines:=lines||jsonb_build_array(line||jsonb_build_object('stats',stats,'coverage',coverage,'player_id',pid,'conflict',conflict,'dnp',dnp));
  end loop;
  if final->>'mode'='basic' and coalesce((final->>'phone')::boolean,false)=false then
   for supplied in select basketball_private.book_manual_line(value) from jsonb_array_elements(coalesce(supplement->'players','[]')) loop
    supplementary_pid:=basketball_private.book_player_id(account_id,team_season,supplied,false);
    select count(*) into supplied_matches from jsonb_array_elements(supplement->'players') p where basketball_private.book_player_id(account_id,team_season,p,false)=supplementary_pid;
    if supplementary_pid is not null and supplied_matches=1 and supplied->>'conflict'<>'true' and not exists(select from jsonb_array_elements(lines) l where l->>'player_id'=supplementary_pid::text) then
     lines:=lines||jsonb_build_array(supplied||jsonb_build_object('player_id',supplementary_pid));
    end if;
   end loop;
  end if;
  output:=output||jsonb_build_array(final||jsonb_build_object('id','live:'||(final->>'id'),'season_key',team_season,'players',lines,'pending_manual',pending));
 end loop;
 for entry in select value from jsonb_array_elements(snapshot->'manual') loop
  if nullif(entry->>'live_game_id','') is not null then continue; end if;
  if exists(select from jsonb_array_elements(snapshot->'finals') f where f->>'game_day'=entry->>'game_day' and basketball_private.book_normalize(f->>'opponent')=basketball_private.book_normalize(entry->>'opponent')) then continue; end if;
  select count(*) into count_matches from jsonb_array_elements(snapshot->'manual') m where nullif(m->>'live_game_id','') is null and m->>'game_day'=entry->>'game_day' and basketball_private.book_normalize(m->>'opponent')=basketball_private.book_normalize(entry->>'opponent');
  if count_matches<>1 then continue; end if;
  lines:='[]';
  for line in select basketball_private.book_manual_line(value) from jsonb_array_elements(entry->'players') loop
   pid:=basketball_private.book_player_id(account_id,team_season,line,false);
   lines:=lines||jsonb_build_array(line||jsonb_build_object('player_id',pid));
  end loop;
  output:=output||jsonb_build_array(entry||jsonb_build_object('id','manual:'||(entry->>'id'),'season_key',team_season,'players',lines,'pending_manual',false));
 end loop;
 return output;
end $$;

create function public.reconcile_basketball_season_metric(team_season text,athlete_id uuid,stat_key text,expected_import_version integer,expected_game_revision text,all_games_confirmed boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare own uuid:=auth.uid(); imported public.basketball_season_imports; prior public.basketball_season_reconciliations; saved public.basketball_season_reconciliations; snapshot jsonb; games jsonb; g jsonb; line jsonb; n int; total bigint:=0;
begin
 perform basketball_private.book_check_owner(own); perform basketball_private.book_check_season(team_season);
 if all_games_confirmed is not true or stat_key<>all(array['pts','pf','fgm','fga','tm','ftm','reb','ast','stl','blk','to']) then raise exception 'Confirm that all season games have been entered.'; end if;
 perform pg_advisory_xact_lock(hashtextextended(own::text||'|'||team_season,0));
 select * into imported from public.basketball_season_imports where owner_id=own and season_key=team_season and player_id=athlete_id for update;
 if not found then raise exception 'Import access required.' using errcode='42501'; end if;
 if imported.version is distinct from expected_import_version then raise exception 'This import changed. Reload before reviewing.' using errcode='40001'; end if;
 if imported.verified is not true or not (imported.totals ? stat_key) or coalesce(imported.expected_games,0)<=0 then raise exception 'Verify the imported total and enter the expected team game count first.'; end if;
 snapshot:=basketball_private.book_season_snapshot(own,team_season);
 if expected_game_revision is distinct from snapshot->>'game_revision' then raise exception 'The game history changed. Reload before reviewing.' using errcode='40001'; end if;
 if exists(select from jsonb_array_elements(snapshot->'manual') m where nullif(m->>'live_game_id','') is null group by m->>'game_day',basketball_private.book_normalize(m->>'opponent') having count(*)>1)
 or exists(select from jsonb_array_elements(snapshot->'finals') f group by f->>'id' having count(distinct f)>1) then
  raise exception 'Review duplicate or conflicting game records before reconciling.';
 end if;
 games:=basketball_private.book_canonical_games(own,team_season,snapshot);
 if jsonb_array_length(games)<>imported.expected_games then raise exception 'The number of entered games does not match the expected season.'; end if;
 for g in select value from jsonb_array_elements(games) loop
  if g->>'pending_manual'='true' then raise exception 'Review matching manual and live games before reconciling.'; end if;
  select count(*) into n from jsonb_array_elements(g->'players') p where p->>'player_id'=athlete_id::text;
  if n<>1 then raise exception 'Every game needs one unambiguous player line or explicit DNP.'; end if;
  select value into line from jsonb_array_elements(g->'players') p where p->>'player_id'=athlete_id::text;
  if line->>'conflict'='true' or line->'coverage'->>stat_key is distinct from 'true' or not (line->'stats' ? stat_key) then raise exception 'Every game needs a complete recorded value for this statistic.'; end if;
  total:=total+(line->'stats'->>stat_key)::bigint;
 end loop;
 if total<>(imported.totals->>stat_key)::bigint then raise exception 'Game totals differ from the imported total. Review the difference first.'; end if;
 select * into prior from public.basketball_season_reconciliations where owner_id=own and season_key=team_season and player_id=athlete_id and metric=stat_key;
 insert into public.basketball_season_reconciliations(owner_id,season_key,player_id,metric,import_version,game_revision)
 values(own,team_season,athlete_id,stat_key,imported.version,snapshot->>'game_revision')
 on conflict(owner_id,season_key,player_id,metric) do update set import_version=excluded.import_version,game_revision=excluded.game_revision,verified_at=now() returning * into saved;
 perform basketball_private.book_audit('reconciliation',team_season||'|'||athlete_id::text||'|'||stat_key,case when prior.player_id is not null then to_jsonb(prior) end,to_jsonb(saved));
 return to_jsonb(saved);
end $$;

create function public.save_basketball_season_entry(entry_data jsonb,expected_version integer default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare own uuid:=auth.uid(); old_row public.basketball_season_entries; saved public.basketball_season_entries;
 target uuid:=nullif(entry_data->>'id','')::uuid; k text:=entry_data->>'season_key'; live_id text:=nullif(entry_data->>'live_game_id','');
 day date; opponent_name text; score int; against int; player jsonb; clean_players jsonb:='[]'; cleaned jsonb;
 nm text; jersey text; pid uuid; st jsonb; dnp boolean; ids text[]:='{}'; identity text; total bigint:=0;
 snapshot jsonb; final jsonb; live_lines jsonb; live_line jsonb; count_matches int; field text; current_pid uuid; merged_games jsonb; merged_game jsonb;
begin
 perform basketball_private.book_check_owner(own); perform basketball_private.book_check_season(k);
 if entry_data is null or jsonb_typeof(entry_data)<>'object' or jsonb_typeof(entry_data->'players') is distinct from 'array'
 or jsonb_array_length(entry_data->'players')>100 or octet_length((entry_data->'players')::text)>100000 then raise exception 'Enter a valid box score with up to 100 player lines.'; end if;
 perform pg_advisory_xact_lock(hashtextextended(own::text||'|'||k,0));
 if target is not null then
  select * into old_row from public.basketball_season_entries where id=target and owner_id=own for update;
  if not found then raise exception 'Entry access required.' using errcode='42501'; end if;
  if expected_version is distinct from old_row.version then raise exception 'This entry changed. Reload before editing.' using errcode='40001'; end if;
  if old_row.season_key<>k then raise exception 'An existing entry cannot move to a different season.'; end if;
  if old_row.live_game_id is not null and old_row.live_game_id is distinct from live_id then raise exception 'A supplement must remain attached to its original live game.'; end if;
 elsif expected_version is not null then raise exception 'This entry changed. Reload before editing.' using errcode='40001'; end if;
 snapshot:=basketball_private.book_season_snapshot(own,k);
 if live_id is not null then
  select value into final from jsonb_array_elements(snapshot->'finals') where value->>'id'=live_id;
  if final is null then raise exception 'Choose a completed live game from this owner and season.' using errcode='42501'; end if;
  day:=(final->>'game_day')::date; opponent_name:=final->>'opponent'; score:=(final->>'points')::int; against:=(final->>'opponent_points')::int;
  live_lines:=basketball_private.book_live_lines(final);
  if exists(select from public.basketball_season_entries e where e.owner_id=own and e.season_key=k and e.live_game_id=live_id and e.id is distinct from target) then
   raise exception 'This live game already has supplemental stats. Open that entry to edit.' using errcode='23505';
  end if;
 else
  day:=(entry_data->>'game_day')::date; opponent_name:=btrim(entry_data->>'opponent');
  score:=(entry_data->>'points')::int; against:=(entry_data->>'opponent_points')::int;
  if exists(select from jsonb_array_elements(snapshot->'finals') f where f->>'game_day'=day::text and basketball_private.book_normalize(f->>'opponent')=basketball_private.book_normalize(opponent_name)) then
   raise exception 'This matchup already has a live final. Use Supplement stats on that game.' using errcode='23505';
  end if;
  if exists(select from public.basketball_season_entries e where e.owner_id=own and e.season_key=k and e.live_game_id is null and e.game_day=day and basketball_private.book_normalize(e.opponent)=basketball_private.book_normalize(opponent_name) and e.id is distinct from target) then
   raise exception 'This matchup already has a manual box score. Open it to edit.' using errcode='23505';
  end if;
 end if;
 if day is null or opponent_name is null or length(btrim(opponent_name)) not between 1 and 90 or score is null or against is null or score not between 0 and 999 or against not between 0 and 999 then raise exception 'Enter a date, opponent and whole-number final scores from 0 to 999.'; end if;
 if live_id is null and ((entry_data->>'points') !~ '^[0-9]+$' or (entry_data->>'opponent_points') !~ '^[0-9]+$') then raise exception 'Final scores must be whole numbers.'; end if;
 for player in select value from jsonb_array_elements(entry_data->'players') loop
  if jsonb_typeof(player)<>'object' then raise exception 'Each player needs a name and stats.'; end if;
  nm:=btrim(player->>'name'); jersey:=basketball_private.book_jersey(player->>'number'); pid:=nullif(player->>'player_id','')::uuid; st:=coalesce(player->'stats','{}'); dnp:=coalesce((player->>'dnp')::boolean,false);
  if nm is null or length(nm) not between 1 and 100 or (nullif(btrim(player->>'number'),'') is not null and jersey is null) then raise exception 'Give every player a name and valid jersey number.'; end if;
  perform basketball_private.book_check_stats(st);
  if pid is not null and not exists(select from public.basketball_player_seasons m where m.owner_id=own and m.season_key=k and m.player_id=pid) then raise exception 'Choose a player linked to this season.' using errcode='42501'; end if;
  if dnp and exists(select from jsonb_each(st) e where (e.value::text)::numeric>0) then raise exception 'A player marked DNP cannot have recorded stats.'; end if;
  if live_id is not null then
   if jersey is null then raise exception 'Use a live player jersey when supplementing stats.'; end if;
   select count(*) into count_matches from jsonb_array_elements(live_lines) p where basketball_private.book_jersey(p->>'number')=jersey;
   if count_matches=0 and final->>'mode'='basic' and coalesce((final->>'phone')::boolean,false)=false and pid is not null
    and exists(select from public.basketball_player_seasons m where m.owner_id=own and m.season_key=k and m.player_id=pid and m.number=jersey) then
    live_line:=jsonb_build_object('stats','{}'::jsonb); current_pid:=pid;
   else
    if count_matches<>1 then raise exception 'This live player could not be identified unambiguously.'; end if;
    select value into live_line from jsonb_array_elements(live_lines) p where basketball_private.book_jersey(p->>'number')=jersey;
    current_pid:=basketball_private.book_player_id(own,k,live_line,true);
   end if;
   if current_pid is null or (pid is not null and current_pid is distinct from pid) then raise exception 'Review the player roster link before saving this supplement.'; end if;
   pid:=current_pid;
   if dnp and exists(select from jsonb_each(live_line->'stats') s where (s.value::text)::numeric>0) then raise exception 'A player with recorded live activity cannot be marked DNP.'; end if;
   foreach field in array array['pts','pf','fgm','fga','tm','ftm','reb','ast','stl','blk','to'] loop
    if live_line->'stats' ? field and st ? field and live_line->'stats'->field is distinct from st->field then
     raise exception 'Live recorded stats are locked. Enter only missing stats.';
    end if;
   end loop;
   perform basketball_private.book_check_stats(st||(live_line->'stats'),1000000000);
  end if;
  -- Check the resolved identity, after the live lookup. An explicit ID and an
  -- omitted ID for the same player must not become two rows after normalization.
  current_pid:=coalesce(pid,basketball_private.book_player_id(own,k,player,false));
  identity:=case when current_pid is not null then 'id:'||current_pid::text when jersey is not null then 'number:'||jersey else 'name:'||basketball_private.book_normalize(nm) end;
  if identity=any(ids) then raise exception 'Enter each player once.'; end if;
  ids:=array_append(ids,identity);
  cleaned:=jsonb_build_object('name',nm,'stats',st);
  if jersey is not null then cleaned:=cleaned||jsonb_build_object('number',jersey); end if;
  if pid is not null then cleaned:=cleaned||jsonb_build_object('player_id',pid); end if;
  if dnp then cleaned:=cleaned||jsonb_build_object('dnp',true); end if;
  clean_players:=clean_players||jsonb_build_array(cleaned);
  total:=total+coalesce((st->>'pts')::bigint,0);
 end loop;
 if live_id is null and total>score then raise exception 'Player points exceed the team score.'; end if;
 if live_id is not null then
  snapshot:=jsonb_set(snapshot,'{manual}',coalesce((select jsonb_agg(value) from jsonb_array_elements(snapshot->'manual') where value->>'id' is distinct from target::text),'[]')||jsonb_build_array(jsonb_build_object('id',coalesce(target,gen_random_uuid()),'live_game_id',live_id,'players',clean_players)));
  merged_games:=basketball_private.book_canonical_games(own,k,snapshot);
  select value into merged_game from jsonb_array_elements(merged_games) where value->>'id'='live:'||live_id;
  select coalesce(sum((p->'stats'->>'pts')::bigint),0) into total from jsonb_array_elements(merged_game->'players') p;
  if total>score then raise exception 'Merged player points exceed the live team score.'; end if;
 end if;
 if target is null then
  insert into public.basketball_season_entries(owner_id,season_key,game_day,opponent,points,opponent_points,players,live_game_id)
   values(own,k,day,opponent_name,score,against,clean_players,live_id) returning * into saved;
 else
  update public.basketball_season_entries set game_day=day,opponent=opponent_name,points=score,opponent_points=against,players=clean_players,live_game_id=live_id,version=version+1 where id=target returning * into saved;
 end if;
 perform basketball_private.book_audit('season_entry',saved.id::text,case when old_row.id is not null then to_jsonb(old_row) end,to_jsonb(saved));
 return to_jsonb(saved);
end $$;

create function public.save_basketball_school_record(record_data jsonb,expected_version integer default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare own uuid:=auth.uid(); target uuid:=nullif(record_data->>'id','')::uuid; old_row public.basketball_school_records; saved public.basketball_school_records;
 s text:=basketball_private.book_normalize(record_data->>'school'); p text:=basketball_private.book_normalize(record_data->>'program'); l text:=basketball_private.book_normalize(record_data->>'level');
 sc text:=record_data->>'scope'; metric_name text:=record_data->>'metric'; holder_name text:=btrim(record_data->>'holder'); period_name text:=btrim(record_data->>'period'); src text:=btrim(record_data->>'source'); amount numeric:=(record_data->>'value')::numeric; confirmed boolean:=coalesce((record_data->>'verified')::boolean,false);
begin
 perform basketball_private.book_check_owner(own);
 if length(s) not between 1 and 100 or length(p) not between 1 and 40 or length(l) not between 1 and 40
 or sc is null or sc not in ('game','season','career') or metric_name is null or metric_name not in ('pts','reb','ast','tm','stl','blk','games','ppg')
 or holder_name is null or length(holder_name) not between 1 and 100 or period_name is null or length(period_name) not between 1 and 100
 or src is null or length(src) not between 1 and 1000 or amount is null or amount<0 or amount>1000000000 or amount::text in ('NaN','Infinity','-Infinity')
 or (metric_name<>'ppg' and amount<>trunc(amount)) or (metric_name='ppg' and sc<>'season') or (metric_name='games' and sc='game') then raise exception 'Enter a valid record, holder, period and source.'; end if;
 if target is null then
  if expected_version is not null then raise exception 'This record changed. Reload before editing.' using errcode='40001'; end if;
  insert into public.basketball_school_records(owner_id,school,program,level,scope,metric,holder,period,source,verified,value)
   values(own,s,p,l,sc,metric_name,holder_name,period_name,src,confirmed,amount) returning * into saved;
 else
  select * into old_row from public.basketball_school_records where id=target and owner_id=own for update;
  if not found then raise exception 'Record access required.' using errcode='42501'; end if;
  if expected_version is distinct from old_row.version then raise exception 'This record changed. Reload before editing.' using errcode='40001'; end if;
  if (old_row.school,old_row.program,old_row.level) is distinct from (s,p,l) then raise exception 'A record cannot move to a different school, program or level.'; end if;
  update public.basketball_school_records set scope=sc,metric=metric_name,holder=holder_name,period=period_name,source=src,verified=confirmed,value=amount,version=version+1 where id=target returning * into saved;
 end if;
 perform basketball_private.book_audit('school_record',saved.id::text,case when old_row.id is not null then to_jsonb(old_row) end,to_jsonb(saved));
 return to_jsonb(saved);
end $$;

-- Private helpers are never RPCs. Every public entry point has explicit grants and owner checks.
revoke all on function basketball_private.book_normalize(text),basketball_private.book_jersey(text),basketball_private.book_check_owner(uuid),basketball_private.book_check_season(text),basketball_private.book_check_stats(jsonb,bigint),basketball_private.book_audit(text,text,jsonb,jsonb),basketball_private.book_live_lines(jsonb),basketball_private.book_manual_line(jsonb),basketball_private.book_player_id(uuid,text,jsonb,boolean),basketball_private.book_season_snapshot(uuid,text),basketball_private.book_canonical_games(uuid,text,jsonb) from public,anon,authenticated;
revoke all on function public.save_basketball_player(jsonb,integer),public.save_basketball_player_season(jsonb,integer),public.save_basketball_season_import(jsonb,integer),public.read_basketball_career_book(uuid,text),public.reconcile_basketball_season_metric(text,uuid,text,integer,text,boolean),public.save_basketball_season_entry(jsonb,integer),public.save_basketball_school_record(jsonb,integer) from public,anon,authenticated;
grant execute on function public.save_basketball_player(jsonb,integer),public.save_basketball_player_season(jsonb,integer),public.save_basketball_season_import(jsonb,integer),public.read_basketball_career_book(uuid,text),public.reconcile_basketball_season_metric(text,uuid,text,integer,text,boolean),public.save_basketball_season_entry(jsonb,integer),public.save_basketball_school_record(jsonb,integer) to authenticated;
commit;

-- An administrator may clean up empty starts only for explicitly assigned scorer accounts.
create table basketball_private.false_start_scorers (
  admin_id uuid not null references auth.users(id) on delete cascade,
  scorer_id uuid not null references auth.users(id) on delete cascade,
  primary key (admin_id, scorer_id)
);
create table basketball_private.false_start_trash (
  game_id text primary key references public.live_games(id) on delete cascade,
  version bigint not null
);
alter table basketball_private.false_start_scorers enable row level security;
alter table basketball_private.false_start_trash enable row level security;
revoke all on basketball_private.false_start_scorers, basketball_private.false_start_trash from public, anon, authenticated;

create function basketball_private.is_empty_start(s jsonb, entry public.game_center_games)
returns boolean language sql immutable set search_path='' as $$
  select entry.sport='basketball' and entry.status='live' and entry.period=1
    and entry.home_score=0 and entry.away_score=0
    and coalesce(s->'events','[]'::jsonb)='[]'::jsonb
    and (s->>'libraryStatus') is distinct from 'trash'
    and (s->>'libraryStatus') is distinct from 'completed'
    and (s->>'finished') is distinct from 'true' and (s->>'finalAt') is null;
$$;
revoke all on function basketball_private.is_empty_start(jsonb,public.game_center_games) from public, anon, authenticated;

-- Only the public game code is needed for live cards. Return names for the restore list.
create function basketball_private.false_start_actions()
returns table (game_code text, in_trash boolean, revision text, away_name text, home_name text)
language sql stable security definer set search_path='' as $$
  select g.id, false, c.updated_at::text, null::text, null::text
  from basketball_private.false_start_scorers a
  join public.live_games g on g.owner_id=a.scorer_id
  join public.game_center_games c on c.id=g.id
  where a.admin_id=(select auth.uid()) and basketball_private.is_empty_start(g.state,c)
  union all
  select g.id, true, t.version::text, g.state->>'away', g.state->>'home'
  from basketball_private.false_start_scorers a
  join public.live_games g on g.owner_id=a.scorer_id
  join basketball_private.false_start_trash t on t.game_id=g.id
  where a.admin_id=(select auth.uid()) and g.state->>'libraryStatus'='trash'
    and g.state->>'version'=t.version::text;
$$;

create function basketball_private.set_false_start_trash(game_code text, revision text, restore boolean)
returns void language plpgsql security definer set search_path='' as $$
declare
  game public.live_games;
  entry public.game_center_games;
  s jsonb;
  now_ms bigint := floor(extract(epoch from clock_timestamp())*1000);
  next_version bigint;
begin
  select g.* into game from public.live_games g
  join basketball_private.false_start_scorers a on a.scorer_id=g.owner_id
  where g.id=game_code and a.admin_id=(select auth.uid())
  for update of g for share of a;
  if not found then raise exception 'This game is unavailable for your account.' using errcode='42501'; end if;
  s := game.state;
  next_version := greatest(now_ms, coalesce((s->>'version')::bigint,0)+1);
  if restore then
    if s->>'libraryStatus' is distinct from 'trash' or s->>'version' is distinct from revision then
      raise exception 'This game has changed. Refresh Game Center.';
    end if;
    delete from basketball_private.false_start_trash t where t.game_id=game.id and t.version::text=revision;
    if not found then raise exception 'This false start is no longer in Game Center Trash.'; end if;
    s := (s - 'statusBeforeTrash') || jsonb_build_object('libraryStatus','active');
  else
    select * into entry from public.game_center_games c where c.id=game.id;
    if not found or not basketball_private.is_empty_start(s,entry)
       or entry.updated_at is distinct from revision::timestamptz then
      raise exception 'This game has changed or has recorded play. Refresh Game Center.';
    end if;
    if s->>'running'='true' and (s->>'startedAt') is not null then
      s := s || jsonb_build_object('seconds',greatest(0,(s->>'seconds')::int-greatest(0,(now_ms-(s->>'startedAt')::bigint)/1000)));
    end if;
    s := s || jsonb_build_object('libraryStatus','trash','statusBeforeTrash','active','running',false,'startedAt',null);
    insert into basketball_private.false_start_trash(game_id,version) values (game.id,next_version)
      on conflict (game_id) do update set version=excluded.version;
  end if;
  update public.live_games set state=s || jsonb_build_object('version',next_version) where id=game.id;
end;
$$;

create function public.basketball_false_start_actions()
returns table (game_code text, in_trash boolean, revision text, away_name text, home_name text)
language sql stable security invoker set search_path='' as $$
  select * from basketball_private.false_start_actions();
$$;
create function public.set_basketball_false_start_trash(game_code text, revision text, restore boolean)
returns void language sql security invoker set search_path='' as $$
  select basketball_private.set_false_start_trash(game_code,revision,restore);
$$;
revoke all on function basketball_private.false_start_actions(), public.basketball_false_start_actions(),
  basketball_private.set_false_start_trash(text,text,boolean), public.set_basketball_false_start_trash(text,text,boolean)
  from public, anon;
grant execute on function basketball_private.false_start_actions(), public.basketball_false_start_actions(),
  basketball_private.set_false_start_trash(text,text,boolean), public.set_basketball_false_start_trash(text,text,boolean)
  to authenticated;

-- Existing public links follow the same basketball Trash status as Game Center.
create or replace function public.refresh_live_scoreboard()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if coalesce(new.state->>'sport','basketball')='basketball' and new.state->>'libraryStatus'='trash' then
    delete from public.live_scoreboards where id=new.id;
    return new;
  end if;
  insert into public.live_scoreboards
  (id,home,away,home_score,away_score,period,seconds,running,started_at,home_color,away_color,clock_mode,logos,updated_at)
  values (
    new.id,
    coalesce(nullif(new.state->'teamBrands'->'home'->>'shortName',''),nullif(new.state->'teamBrands'->'home'->>'nickname',''),new.state->>'home','HOME'),
    coalesce(nullif(new.state->'teamBrands'->'away'->>'shortName',''),nullif(new.state->'teamBrands'->'away'->>'nickname',''),new.state->>'away','AWAY'),
    coalesce((new.state->'scores'->>'home')::integer,0),
    coalesce((new.state->'scores'->>'away')::integer,0),
    coalesce((new.state->>'period')::integer,1),
    coalesce((new.state->>'seconds')::integer,480),
    coalesce((new.state->>'running')::boolean,false),
    nullif(new.state->>'startedAt','')::bigint,
    new.state->'colors'->>'home',
    new.state->'colors'->>'away',
    case when new.state->>'sport'='soccer' and new.state->>'clockMode'='down' then 'down' else 'up' end,
    jsonb_build_object('home',coalesce(new.state->'logos'->>'home',''),'away',coalesce(new.state->'logos'->>'away','')),
    now()
  )
  on conflict (id) do update set
    home=excluded.home, away=excluded.away,
    home_score=excluded.home_score,away_score=excluded.away_score,
    period=excluded.period,seconds=excluded.seconds,
    running=excluded.running,started_at=excluded.started_at,
    home_color=excluded.home_color,away_color=excluded.away_color,
    clock_mode=excluded.clock_mode,logos=excluded.logos,updated_at=now();
  return new;
end;
$$;

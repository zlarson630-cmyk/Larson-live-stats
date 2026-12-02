-- Assignment belongs to the private game row, outside every public scoreboard.
alter table public.live_games add column scorer_email text;
create index live_games_assigned_email on public.live_games(scorer_email) where scorer_email is not null;

create function basketball_private.scorer_email() returns text
language sql stable security definer set search_path = '' as $$
 select lower(email) from auth.users where id=(select auth.uid()) and email_confirmed_at is not null
$$;
revoke all on function basketball_private.scorer_email() from public, anon;
grant execute on function basketball_private.scorer_email() to authenticated;
create policy "assigned basketball scorer reads game" on public.live_games
 for select to authenticated using (
 scorer_email=(select basketball_private.scorer_email())
 and coalesce(state->>'sport','basketball')='basketball'
 and coalesce(state->>'libraryStatus','active')<>'trash');

create function basketball_private.save_assigned_game(game_code text,previous_version jsonb,next_state jsonb)
returns table(state jsonb) language plpgsql security definer set search_path='' as $$
declare
 current_game jsonb;
 editable text[]:=array['version','libraryStatus','liveStarted','running','startedAt','seconds','events',
 'saveReceipts','finalAt','scores','fouls','timeouts','period','possession','possessionEvent',
 'offenseTeam','offenseEvent','rosters','pendingSubs','minuteLineups','minuteBaseline','clockFormat',
 'overtimeSeconds','periodSeconds','screenSidesSwapped','phoneBookStats','scoringMode','modeHistory',
 'statCoveragePartial','shotChartEnabled','reboundPrompts','scorerNotes'];
begin
 select g.state into current_game from public.live_games g where g.id=game_code
 and g.scorer_email=basketball_private.scorer_email() and coalesce(g.state->>'sport','basketball')='basketball'
 and coalesce(g.state->>'libraryStatus','active') in ('scheduled','active','completed') for update;
 if not found then raise exception 'Scorer assignment is no longer active.' using errcode='42501'; end if;
 if current_game->'version' is distinct from previous_version then return; end if;
 if current_game->>'libraryStatus'='completed' then
  editable:=array['scorerFeedback','version','saveReceipts'];
 elsif next_state->>'libraryStatus'='completed' and not (next_state ? 'tagTeam') then
  editable:=array_append(editable,'tagTeam');
 end if;
 if jsonb_typeof(next_state) is distinct from 'object'
 or jsonb_typeof(next_state->'version') is distinct from 'number'
 or (next_state->>'version')::numeric<=coalesce((current_game->>'version')::numeric,0)
 or coalesce(next_state->>'libraryStatus','active') not in ('active','completed')
 or (current_game - editable) is distinct from (next_state - editable)
 then raise exception 'This change requires the game owner.' using errcode='42501'; end if;
 return query update public.live_games as g set state=next_state where g.id=game_code returning g.state;
end;
$$;
revoke all on function basketball_private.save_assigned_game(text,jsonb,jsonb) from public,anon;
grant execute on function basketball_private.save_assigned_game(text,jsonb,jsonb) to authenticated;
create function public.save_assigned_basketball(game_code text,previous_version jsonb,next_state jsonb)
returns table(state jsonb) language sql security invoker set search_path='' as $$
 select * from basketball_private.save_assigned_game(game_code,previous_version,next_state)
$$;
revoke all on function public.save_assigned_basketball(text,jsonb,jsonb) from public,anon;
grant execute on function public.save_assigned_basketball(text,jsonb,jsonb) to authenticated;

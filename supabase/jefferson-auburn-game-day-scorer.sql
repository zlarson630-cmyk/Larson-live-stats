create or replace function basketball_private.school_scorer(game jsonb) returns boolean language sql stable security invoker set search_path='' as $$
 select coalesce(game->>'sport','basketball')='basketball'
 and coalesce(game->>'libraryStatus','active') in ('scheduled','active')
 and exists (select 1 from public.official_scorekeepers o where o.user_id=(select auth.uid()) and o.user_id='7badec18-78b5-4979-a588-10056b2086fc'::uuid and lower(trim(o.school)) in ('jefferson','auburn') and lower(trim(o.school)) in (lower(trim(game->>'home')),lower(trim(game->>'away'))))
$$;
revoke all on function basketball_private.school_scorer(jsonb) from public,anon;
grant execute on function basketball_private.school_scorer(jsonb) to authenticated;
create policy "school basketball scorer reads game" on public.live_games for select to authenticated using (basketball_private.school_scorer(state));
CREATE OR REPLACE FUNCTION basketball_private.save_assigned_game(game_code text, previous_version jsonb, next_state jsonb)
 RETURNS TABLE(state jsonb)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 current_game jsonb;
 editable text[]:=array['version','libraryStatus','liveStarted','running','startedAt','seconds','events',
 'saveReceipts','finalAt','scores','fouls','timeouts','period','possession','possessionEvent',
 'offenseTeam','offenseEvent','rosters','pendingSubs','minuteLineups','minuteBaseline','clockFormat',
 'overtimeSeconds','periodSeconds','screenSidesSwapped','phoneBookStats','scoringMode','modeHistory',
 'statCoveragePartial','shotChartEnabled','reboundPrompts','scorerNotes'];
begin
 select g.state into current_game from public.live_games g where g.id=game_code
 and (g.scorer_email=basketball_private.scorer_email() or basketball_private.school_scorer(g.state)) and coalesce(g.state->>'sport','basketball')='basketball'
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
$function$
;
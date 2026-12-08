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
 'offenseTeam','offenseEvent','rosters','startingLineups','pendingSubs','minuteLineups','minuteBaseline','clockFormat',
 'overtimeSeconds','periodSeconds','screenSidesSwapped','phoneBookStats','scoringMode','modeHistory',
 'statCoveragePartial','shotChartEnabled','reboundPrompts','scorerNotes'];
begin
 select g.state into current_game from public.live_games g where g.id=game_code
 and (g.scorer_email=basketball_private.scorer_email() or basketball_private.school_scorer(g.state)) and coalesce(g.state->>'sport','basketball')='basketball'
 and coalesce(g.state->>'libraryStatus','active') in ('scheduled','active','completed') for update;
 if not found then raise exception 'Scorer assignment is no longer active.' using errcode='42501'; end if;
 if current_game->'version' is distinct from previous_version then return; end if;
 if current_game->>'libraryStatus'='scheduled' and next_state->>'libraryStatus'='scheduled' then
  editable:=array['version','rosters','startingLineups','minuteLineups'];
 elsif current_game->>'libraryStatus'='completed' then
  editable:=array['scorerFeedback','version','saveReceipts'];
 elsif next_state->>'libraryStatus'='completed' and not (next_state ? 'tagTeam') then
  editable:=array_append(editable,'tagTeam');
 end if;
 if jsonb_typeof(next_state) is distinct from 'object'
 or jsonb_typeof(next_state->'version') is distinct from 'number'
 or (next_state->>'version')::numeric<=coalesce((current_game->>'version')::numeric,0)
 or (coalesce(next_state->>'libraryStatus','active') not in ('active','completed') and not (current_game->>'libraryStatus' is not distinct from 'scheduled' and next_state->>'libraryStatus' is not distinct from 'scheduled'))
 or (current_game - editable) is distinct from (next_state - editable)
 then raise exception 'This change requires the game owner.' using errcode='42501'; end if;
 return query update public.live_games as g set state=next_state where g.id=game_code returning g.state;
end;
$function$
;
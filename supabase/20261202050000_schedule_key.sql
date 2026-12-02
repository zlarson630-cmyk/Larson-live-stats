create unique index live_games_owner_schedule_key
on public.live_games(owner_id,(state->>'scheduleKey'))
where state->>'scheduleKey' is not null;

create function basketball_private.game_branding(game_code text)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_object_agg(side,jsonb_build_object(
   'name',left(coalesce(nullif(brand->>'displayName',''),nullif(brand->>'name',''),g.state->>side),100),
   'logo',coalesce(nullif(b.logos->>side,''),brand->>'logo'),
   'jersey',brand#>>'{scheme,jersey}','ink',brand#>>'{scheme,ink}','accent',brand#>>'{scheme,accent}'
 ))
 from public.live_scoreboards b join public.live_games g using(id)
 cross join (values ('away'),('home')) t(side)
 cross join lateral (select g.state->'teamBrands'->side as brand) v
 where b.id=game_code and coalesce(g.state->>'sport','basketball')='basketball'
 and g.state->>'libraryStatus' is distinct from 'trash'
$$;
create function public.basketball_game_branding(game_code text)
returns jsonb language sql stable set search_path='' as $$
 select basketball_private.game_branding(game_code)
$$;
grant execute on function basketball_private.game_branding(text),public.basketball_game_branding(text) to anon,authenticated;

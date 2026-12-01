-- Run against a disposable database with the basketball migrations installed.
begin;
insert into auth.users(id) values ('11111111-1111-4111-8111-111111111111'), ('22222222-2222-4222-8222-222222222222');
insert into basketball_private.false_start_scorers values ('11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222');
insert into public.live_games (id,owner_id,state)
select code,'22222222-2222-4222-8222-222222222222', '{"liveStarted":true,"home":"Home","away":"Away","period":1,"seconds":480}'::jsonb || extra
from (values ('QA0001','{}'::jsonb), ('QA0002','{"libraryStatus":"completed","scores":{"away":45,"home":42}}'),
             ('QA0003','{"events":[{"kind":"foul"}]}'), ('QA0004','{"period":2}'), ('QA0005','{"scores":{"home":2}}')) as g(code,extra);
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$
declare
  token text;
begin
  if exists(select 1 from public.live_games where id='QA0001') then raise exception 'Private game readable'; end if;
  select revision into strict token from public.basketball_false_start_actions() where game_code='QA0001';
  if exists(select 1 from public.basketball_false_start_actions() where game_code in ('QA0002','QA0003','QA0004','QA0005')) then
    raise exception 'Protected game offered for removal';
  end if;
  begin
    perform public.set_basketball_false_start_trash('QA0001','2000-01-01',false);
    raise exception 'Stale card accepted';
  exception when raise_exception then if sqlerrm like 'Stale card%' then raise; end if; end;
  begin
    perform public.set_basketball_false_start_trash('QA0002',token,false);
    raise exception 'Final accepted';
  exception when raise_exception then if sqlerrm like 'Final accepted%' then raise; end if; end;
  perform public.set_basketball_false_start_trash('QA0001',token,false);
  if exists(select from public.live_scoreboards where id='QA0001') or exists(select from public.game_center_games where id='QA0001') then
    raise exception 'Trashed game still public';
  end if;
  if not exists(select from public.game_center_games where id='QA0002' and status='final' and home_score=42 and away_score=45) then raise exception 'Final changed'; end if;
  select revision into strict token from public.basketball_false_start_actions() where game_code='QA0001' and in_trash;
  perform public.set_basketball_false_start_trash('QA0001',token,true);
  if not exists(select from public.game_center_games where id='QA0001' and status='live') or not exists(select from public.live_scoreboards where id='QA0001') then
    raise exception 'Game did not return after restore';
  end if;
  perform set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
  if exists(select from public.basketball_false_start_actions()) then raise exception 'Ordinary scorer has admin actions'; end if;
  begin
    perform public.set_basketball_false_start_trash('QA0001',token,false);
    raise exception 'Ordinary scorer removed game';
  exception when insufficient_privilege then null; end;
  if has_function_privilege('anon','public.set_basketball_false_start_trash(text,text,boolean)','EXECUTE') then
    raise exception 'Guest can execute trash action';
  end if;
end $$;
rollback;

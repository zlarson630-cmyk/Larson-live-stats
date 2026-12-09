create extension if not exists pg_cron;
create extension if not exists pg_net;
create schema if not exists stat_mail;
revoke all on schema stat_mail from public,anon,authenticated;

create table stat_mail.followers (
 game_id text references public.live_games(id) on delete cascade,
 user_id uuid references auth.users(id) on delete cascade,
 quarters boolean not null, halftime boolean not null, final boolean not null,
 primary key(game_id,user_id)
);
create table stat_mail.reports (
 game_id text references public.live_games(id) on delete cascade,
 milestone text, category text not null, subject text not null, body text not null,
 created_at timestamptz not null default now(), primary key(game_id,milestone)
);
create table stat_mail.deliveries (
 id uuid primary key default gen_random_uuid(), game_id text, milestone text, user_id uuid,
 recipient text not null, sender text, request_id bigint, attempted_at timestamptz,
 accepted_at timestamptz, failed boolean not null default false, attempts int not null default 0,
 unique(game_id,milestone,user_id),
 foreign key(game_id,milestone) references stat_mail.reports on delete cascade,
 foreign key(game_id,user_id) references stat_mail.followers on delete cascade
);

create function public.game_email_preferences(game_code text, preferences jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); selected jsonb; ready boolean; ended boolean;
begin
 select g.status='final' into ended from public.game_center_games g where g.id=game_code and g.sport='basketball';
 if not found then return null; end if;
 select count(distinct name)=2 into ready from vault.secrets where name in ('lls_resend_key','lls_stats_from');
 if preferences is not null then
  if not exists(select 1 from auth.users where id=uid and email_confirmed_at is not null) then raise exception 'Sign in with a verified email first.'; end if;
  if jsonb_typeof(preferences->'quarters') is distinct from 'boolean' or jsonb_typeof(preferences->'halftime') is distinct from 'boolean' or jsonb_typeof(preferences->'final') is distinct from 'boolean' then raise exception 'Choose valid updates.'; end if;
  if not ((preferences->>'quarters')::boolean or (preferences->>'halftime')::boolean or (preferences->>'final')::boolean) then
   delete from stat_mail.followers where game_id=game_code and user_id=uid;
  else
   if not ready or ended then raise exception 'Email updates are unavailable for this game.'; end if;
   insert into stat_mail.followers values(game_code,uid,(preferences->>'quarters')::boolean,(preferences->>'halftime')::boolean,(preferences->>'final')::boolean)
    on conflict(game_id,user_id) do update set quarters=excluded.quarters,halftime=excluded.halftime,final=excluded.final;
  end if;
 end if;
 select jsonb_build_object('quarters',quarters,'halftime',halftime,'final',final) into selected from stat_mail.followers where game_id=game_code and user_id=uid;
 return jsonb_build_object('ready',ready,'ended',ended,'selected',selected);
end $$;
revoke all on function public.game_email_preferences(text,jsonb) from public;
grant execute on function public.game_email_preferences(text,jsonb) to anon,authenticated;

create function stat_mail.snapshot(code text,s jsonb,p int,kind text,milestone_key text,label text)
returns integer language plpgsql security definer set search_path='' as $$
declare subject_line text; summary text; box jsonb; team text; leaders text; side text; line text; recipients int:=0;
begin
 subject_line:=label||' · '||(s->>'away')||' '||(s#>>'{scores,away}')||', '||(s->>'home')||' '||(s#>>'{scores,home}');
 summary:=subject_line;
 box:=public.basketball_media_box(code);
 foreach side in array array['away','home'] loop
  team:=s->>side;
  select string_agg(coalesce(per.points,0)::text,' / ' order by n) into line
  from generate_series(1,least(p,99)) n left join (
   select (e->>'period')::int as period,sum((e->>'points')::int) points from jsonb_array_elements(s->'events') e
   where e->>'team'=side and e->>'kind'='score' and e->>'period' ~ '^[0-9]{1,2}$' and e->>'points' in ('1','2','3') group by 1
  ) per on per.period=n;
  summary:=summary||E'\n\n'||team||' · Recorded points by period: '||coalesce(line,'—');
  select string_agg(player||' ('||pts||' pts)',', ' order by pts desc,player) into leaders from (
   select coalesce(nullif(j->>'name',''),'#'||(j->>'number')) as player,(j#>>'{stats,pts}')::int as pts
   from jsonb_array_elements(box#>array['teams',side,'players']) j where j->>'number' ~ '^[0-9]{1,2}$' and (j#>>'{stats,pts}')::int>0 order by pts desc,player limit 3
  ) top;
  if leaders is not null then summary:=summary||E'\nScoring leaders: '||leaders; end if;
 end loop;
 summary:=summary||E'\n\nGame stats and email preferences: https://larsonlivestats.com/view.html?game='||code||'#email-updates';
 insert into stat_mail.reports(game_id,milestone,category,subject,body) values(code,milestone_key,kind,subject_line,summary) on conflict do nothing;
 if found then
  insert into stat_mail.deliveries(game_id,milestone,user_id,recipient)
  select code,milestone_key,f.user_id,u.email from stat_mail.followers f join auth.users u on u.id=f.user_id
  where f.game_id=code and u.email_confirmed_at is not null and case kind when 'final' then f.final when 'halftime' then f.halftime or f.quarters else f.quarters end;
  get diagnostics recipients=row_count;
 else return -1;
 end if;
 return recipients;
end $$;

create function stat_mail.capture() returns trigger language plpgsql security definer set search_path='' as $$
declare s jsonb:=new.state; p int; regulation int; kind text; milestone_key text; label text;
begin
 if s->>'sport' is distinct from 'basketball' or s->>'demo'='true' or s->>'libraryStatus'='trash' or old.state->>'libraryStatus'='completed' then return new; end if;
 if not exists(select 1 from stat_mail.followers where game_id=new.id) then return new; end if;
 if not exists(select 1 from public.game_center_games where id=new.id and sport='basketball') then return new; end if;
 p:=coalesce((old.state->>'period')::int,1);
 regulation:=case when s->>'clockFormat'='halves' then 2 else 4 end;
 if s->>'libraryStatus'='completed' then
  kind:='final'; milestone_key:=kind; label:='Final'; p:=coalesce((s->>'period')::int,p);
 elsif (s->>'period')::int=p+1 and s->>'libraryStatus'='active' then
  milestone_key:='period-'||p;
  kind:=case when p=regulation/2 then 'halftime' else 'quarters' end;
  label:=case when kind='halftime' then 'Halftime' when p>regulation then 'End OT'||(p-regulation) when regulation=2 then 'End H'||p else 'End Q'||p end;
 else return new;
 end if;
 perform stat_mail.snapshot(new.id,s,p,kind,milestone_key,label);
 return new;
exception when others then
 raise warning 'Stat email snapshot failed for game %: %',new.id,sqlstate;
 return new;
end $$;
create trigger zz_basketball_stat_email after update of state on public.live_games for each row
 when (old.state->'period' is distinct from new.state->'period' or old.state->'libraryStatus' is distinct from new.state->'libraryStatus')
 execute function stat_mail.capture();

create function public.email_basketball_stats(game_code text,expected_period int,expected_final boolean)
returns int language plpgsql security definer set search_path='' as $$
declare s jsonb; p int; regulation int; kind text; label text;
begin
 select g.state into s from public.live_games g where g.id=game_code and
 (g.owner_id=auth.uid() or g.scorer_email=basketball_private.scorer_email() or basketball_private.school_scorer(g.state)) for update;
 if not found or s->>'sport' is distinct from 'basketball' or s->>'demo'='true' or
 coalesce(s->>'libraryStatus','') not in ('active','completed') or not exists(select 1 from public.game_center_games where id=game_code and sport='basketball') then raise exception 'Open a published game you score.'; end if;
 if (select count(*) from vault.secrets where name in ('lls_resend_key','lls_stats_from'))<>2 then raise exception 'Email delivery is awaiting sender setup.'; end if;
 p:=(s->>'period')::int;
 if p is distinct from expected_period or (s->>'libraryStatus'='completed') is distinct from expected_final then raise exception 'The game changed. Check the current period.'; end if;
 if expected_final then return stat_mail.snapshot(game_code,s,p,'final','final','Final'); end if;
 if s->>'running'='true' then raise exception 'Stop the clock before confirming the period is over.'; end if;
 if not exists(select 1 from stat_mail.followers where game_id=game_code) then return 0; end if;
 regulation:=case when s->>'clockFormat'='halves' then 2 else 4 end;
 kind:=case when p=regulation/2 then 'halftime' else 'quarters' end;
 label:=case when kind='halftime' then 'Halftime' when p>regulation then 'End OT'||(p-regulation) when regulation=2 then 'End H'||p else 'End Q'||p end;
 return stat_mail.snapshot(game_code,s,p,kind,'period-'||p,label);
end $$;
revoke all on function public.email_basketball_stats(text,int,boolean) from public;
grant execute on function public.email_basketball_stats(text,int,boolean) to authenticated;

create function stat_mail.dispatch() returns void language plpgsql security definer set search_path='' as $$
declare api_key text; from_addr text; delivery record; request bigint;
begin
 if not pg_try_advisory_xact_lock(108334092) then return; end if;
 update stat_mail.deliveries d set accepted_at=case when r.status_code between 200 and 299 then now() end,
  failed=coalesce(r.status_code between 400 and 499 and r.status_code not in (408,429),false),request_id=null
 from net._http_response r where d.request_id=r.id;
 if not exists(select 1 from stat_mail.deliveries where accepted_at is null and not failed and attempts<6) then return; end if;
 select decrypted_secret into api_key from vault.decrypted_secrets where name='lls_resend_key';
 select decrypted_secret into from_addr from vault.decrypted_secrets where name='lls_stats_from';
 if api_key is null or from_addr is null then return; end if;
 for delivery in select d.*,r.subject,r.body from stat_mail.deliveries d join stat_mail.reports r using(game_id,milestone)
  join stat_mail.followers f using(game_id,user_id) join auth.users u on u.id=f.user_id and u.email=d.recipient and u.email_confirmed_at is not null
  join public.game_center_games g on g.id=d.game_id and g.sport='basketball'
  where d.accepted_at is null and not d.failed and d.attempts<6 and r.created_at>now()-interval '2 hours'
  and (d.attempted_at is null or d.attempted_at<now()-interval '2 minutes')
  and case r.category when 'final' then f.final when 'halftime' then f.halftime or f.quarters else f.quarters end
  order by r.created_at,d.id limit 2 for update of d skip locked
 loop
  select net.http_post(url:='https://api.resend.com/emails',headers:=jsonb_build_object('Authorization','Bearer '||api_key,'Idempotency-Key',delivery.id::text,'Content-Type','application/json'),
   body:=jsonb_build_object('from',coalesce(delivery.sender,from_addr),'to',jsonb_build_array(delivery.recipient),'subject',delivery.subject,'text',delivery.body),timeout_milliseconds:=15000) into request;
  update stat_mail.deliveries set request_id=request,sender=coalesce(sender,from_addr),attempted_at=now(),attempts=attempts+1 where id=delivery.id;
 end loop;
end $$;
revoke all on all functions in schema stat_mail from public,anon,authenticated;
-- pg_net requests contain the provider authorization header and recipient address.
revoke all on net.http_request_queue,net._http_response from public,anon,authenticated;
select cron.schedule('lls-basketball-stat-email','5 seconds','select stat_mail.dispatch()');

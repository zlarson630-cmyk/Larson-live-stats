create table directory_private.season_preview_accounts (
 user_id uuid primary key references auth.users on delete cascade
);
revoke all on directory_private.season_preview_accounts from public, anon, authenticated;
insert into directory_private.season_preview_accounts
select a.user_id from directory_private.account_admins a join auth.users u on u.id=a.user_id
where lower(split_part(u.email,'@',1))='zlarson630';
create function public.has_season_preview() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select from directory_private.season_preview_accounts where user_id=auth.uid())
$$;
revoke all on function public.has_season_preview() from public,anon;
grant execute on function public.has_season_preview() to authenticated;
create or replace function public.can_edit_basketball_season(account_id uuid,team_season text) returns boolean
language sql stable security invoker set search_path='' as $$
 select public.has_season_preview() and account_id=auth.uid()
$$;
revoke all on function public.set_season_coach(text,text,boolean) from public,anon,authenticated;
revoke all on public.basketball_season_coaches from public,anon,authenticated;

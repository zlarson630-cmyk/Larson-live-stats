-- Role membership is keyed to accounts. A school can have multiple approved staff.
create table directory_private.account_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
create table directory_private.school_directors (
  user_id uuid references auth.users(id) on delete cascade,
  school text not null check (school = btrim(school) and length(school) between 1 and 80),
  primary key (user_id, school)
);
revoke all on directory_private.account_admins, directory_private.school_directors from public, anon, authenticated;

create function public.my_school_access() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
   'admin', exists(select 1 from directory_private.account_admins where user_id=auth.uid()),
   'director', array(select school from directory_private.school_directors where user_id=auth.uid() order by school),
   'scorer', array(select school from public.official_scorekeepers where user_id=auth.uid() order by school)
 )
$$;

create function public.approve_school_access(account_email text, requested_role text, school_name text)
returns void language plpgsql security definer set search_path='' as $$
declare
  approved_school text := btrim(school_name);
  recipient uuid;
begin
  if approved_school is null or length(approved_school) not between 1 and 80
     or requested_role is null or requested_role not in ('director','scorer') then
    raise exception 'Choose a school and role.';
  end if;
  if not exists(select 1 from directory_private.account_admins where user_id=auth.uid()) then
    if requested_role <> 'scorer' then raise exception 'Administrator approval required.'; end if;
    select d.school into approved_school from directory_private.school_directors d
      where d.user_id=auth.uid() and lower(d.school)=lower(btrim(school_name)) limit 1;
    if approved_school is null then raise exception 'Director approval for this school is required.'; end if;
  end if;
  select id into recipient from auth.users
    where lower(email)=lower(btrim(account_email)) and email_confirmed_at is not null and deleted_at is null;
  if recipient is null then raise exception 'That email needs a confirmed Larson Live Stats account.'; end if;
  if requested_role='director' then
    insert into directory_private.school_directors values(recipient,approved_school) on conflict do nothing;
  else
    insert into public.official_scorekeepers(user_id,school) values(recipient,approved_school) on conflict do nothing;
  end if;
end $$;
revoke all on function public.my_school_access(),public.approve_school_access(text,text,text) from public,anon;
grant execute on function public.my_school_access(),public.approve_school_access(text,text,text) to authenticated;

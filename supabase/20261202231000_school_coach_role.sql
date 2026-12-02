create table directory_private.school_coaches (
 user_id uuid references auth.users(id) on delete cascade,
 school text not null check(school=btrim(school) and length(school) between 1 and 80),
 primary key(user_id,school)
);
revoke all on directory_private.school_coaches from public,anon,authenticated;
alter table directory_private.access_requests drop constraint access_requests_requested_role_check,
 add constraint access_requests_requested_role_check check(requested_role in ('director','scorer','coach'));
create trigger close_coach_request after insert on directory_private.school_coaches
 for each row execute function directory_private.close_granted_request('coach');
create or replace function public.my_school_access() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
   'coach', array(select school from directory_private.school_coaches where user_id=auth.uid() order by school),
   'admin', exists(select 1 from directory_private.account_admins where user_id=auth.uid()),
   'director', array(select school from directory_private.school_directors where user_id=auth.uid() order by school),
   'scorer', array(select school from public.official_scorekeepers where user_id=auth.uid() order by school)
 )
$$;

create or replace function public.approve_school_access(account_email text, requested_role text, school_name text)
returns void language plpgsql security definer set search_path='' as $$
declare
  approved_school text := btrim(school_name);
  recipient uuid;
begin
  if approved_school is null or length(approved_school) not between 1 and 80
     or requested_role is null or requested_role not in ('director','scorer','coach') then
    raise exception 'Choose a school and role.';
  end if;
  if not exists(select 1 from directory_private.account_admins where user_id=auth.uid()) then
    if requested_role not in ('scorer','coach') then raise exception 'Administrator approval required.'; end if;
    select d.school into approved_school from directory_private.school_directors d
      where d.user_id=auth.uid() and lower(d.school)=lower(btrim(school_name)) limit 1;
    if approved_school is null then raise exception 'Director approval for this school is required.'; end if;
  end if;
  select id into recipient from auth.users
    where lower(email)=lower(btrim(account_email)) and email_confirmed_at is not null and deleted_at is null;
  if recipient is null then raise exception 'That email needs a confirmed Larson Live Stats account.'; end if;
  if requested_role='director' then
    insert into directory_private.school_directors values(recipient,approved_school) on conflict do nothing;
  elsif requested_role='coach' then
    insert into directory_private.school_coaches values(recipient,approved_school) on conflict do nothing;
  else
    insert into public.official_scorekeepers(user_id,school) values(recipient,approved_school) on conflict do nothing;
  end if;
end $$;
create or replace function directory_private.can_review_access(s text,r text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select from directory_private.account_admins where user_id=auth.uid())
 or (r in ('scorer','coach') and exists(select from directory_private.school_directors where user_id=auth.uid() and lower(school)=lower(s)))
$$;
revoke all on function directory_private.can_review_access(text,text) from public,anon,authenticated;

create or replace function public.request_school_access(school_name text,requested_role text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from auth.users where id=auth.uid() and email_confirmed_at is not null)
 then raise exception 'Confirm your email before requesting access.'; end if;
 if (requested_role='coach' and exists(select from directory_private.school_coaches where user_id=auth.uid() and lower(school)=lower(trim(school_name))))
 or (requested_role='scorer' and exists(select from public.official_scorekeepers where user_id=auth.uid() and lower(school)=lower(trim(school_name))))
 or (requested_role='director' and exists(select from directory_private.school_directors where user_id=auth.uid() and lower(school)=lower(trim(school_name))))
 then raise exception 'You already have that role for this school.'; end if;
 insert into directory_private.access_requests(applicant,school,requested_role)
 values(auth.uid(),btrim(school_name),requested_role) on conflict do nothing;
end $$;

create function public.admin_account_directory_with_coaches(page_offset integer default 0)
returns table(email text,confirmed boolean,admin boolean,director text[],scorer text[],coach text[])
language plpgsql stable security definer set search_path='' as $$
begin
 if not exists(select from directory_private.account_admins where user_id=auth.uid())
 then raise exception 'Administrator access required.' using errcode='42501'; end if;
 return query select u.email::text,u.email_confirmed_at is not null,
 exists(select from directory_private.account_admins a where a.user_id=u.id),
 array(select d.school from directory_private.school_directors d where d.user_id=u.id order by d.school),
 array(select s.school from public.official_scorekeepers s where s.user_id=u.id order by s.school)
, array(select c.school from directory_private.school_coaches c where c.user_id=u.id order by c.school)
 from auth.users u where u.deleted_at is null order by u.email,u.id limit 50 offset greatest(0,page_offset);
end $$;
revoke all on function public.admin_account_directory_with_coaches(integer) from public,anon;
grant execute on function public.admin_account_directory_with_coaches(integer) to authenticated;

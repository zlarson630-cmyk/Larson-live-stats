create table directory_private.access_requests (
 id uuid primary key default gen_random_uuid(),
 applicant uuid not null references auth.users(id) on delete cascade,
 school text not null check(length(school) between 1 and 80 and school=btrim(school)),
 requested_role text not null check(requested_role in ('scorer','director')),
 status text not null default 'pending' check(status in ('pending','approved','declined')),
 submitted_at timestamptz not null default now(),
 decided_by uuid references auth.users(id) on delete set null
);
create unique index access_request_pending on directory_private.access_requests
 (applicant,lower(school),requested_role) where status='pending';
revoke all on directory_private.access_requests from public,anon,authenticated;

create function directory_private.can_review_access(s text,r text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select from directory_private.account_admins where user_id=auth.uid())
 or (r='scorer' and exists(select from directory_private.school_directors where user_id=auth.uid() and lower(school)=lower(s)))
$$;
revoke all on function directory_private.can_review_access(text,text) from public,anon,authenticated;

create function public.request_school_access(school_name text,requested_role text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from auth.users where id=auth.uid() and email_confirmed_at is not null)
 then raise exception 'Confirm your email before requesting access.'; end if;
 if (requested_role='scorer' and exists(select from public.official_scorekeepers where user_id=auth.uid() and lower(school)=lower(trim(school_name))))
 or (requested_role='director' and exists(select from directory_private.school_directors where user_id=auth.uid() and lower(school)=lower(trim(school_name))))
 then raise exception 'You already have that role for this school.'; end if;
 insert into directory_private.access_requests(applicant,school,requested_role)
 values(auth.uid(),btrim(school_name),requested_role) on conflict do nothing;
end $$;

create function public.school_access_inbox() returns table(request_id uuid,email text,school text,role_name text,status text,mine boolean)
language sql stable security definer set search_path='' as $$
 select r.id,u.email::text,r.school,r.requested_role,r.status,r.applicant=auth.uid()
 from directory_private.access_requests r join auth.users u on u.id=r.applicant
 where r.applicant=auth.uid() or (r.status='pending' and directory_private.can_review_access(r.school,r.requested_role))
 order by r.submitted_at,r.id
$$;

create function public.review_school_access(request_id uuid,approve boolean) returns void
language plpgsql security definer set search_path='' as $$
declare r directory_private.access_requests; recipient_email text;
begin
 select * into r from directory_private.access_requests where id=request_id for update;
 if not found or r.applicant=auth.uid() or not directory_private.can_review_access(r.school,r.requested_role)
 then raise exception 'This request is unavailable.'; end if;
 if r.status<>'pending' then raise exception 'This request has already been reviewed.'; end if;
 if approve is null then raise exception 'Choose a decision.'; end if;
 if approve then
   select email into strict recipient_email from auth.users where id=r.applicant for share;
   perform public.approve_school_access(recipient_email,r.requested_role,r.school);
 end if;
 update directory_private.access_requests set status=case when approve then 'approved' else 'declined' end,decided_by=auth.uid()
 where id=r.id;
end $$;

create function public.admin_account_directory(page_offset integer default 0)
returns table(email text,confirmed boolean,admin boolean,director text[],scorer text[])
language plpgsql stable security definer set search_path='' as $$
begin
 if not exists(select from directory_private.account_admins where user_id=auth.uid())
 then raise exception 'Administrator access required.' using errcode='42501'; end if;
 return query select u.email::text,u.email_confirmed_at is not null,
 exists(select from directory_private.account_admins a where a.user_id=u.id),
 array(select d.school from directory_private.school_directors d where d.user_id=u.id order by d.school),
 array(select s.school from public.official_scorekeepers s where s.user_id=u.id order by s.school)
 from auth.users u where u.deleted_at is null order by u.email,u.id limit 50 offset greatest(0,page_offset);
end $$;
revoke all on function public.request_school_access(text,text),public.school_access_inbox(),
 public.review_school_access(uuid,boolean),public.admin_account_directory(integer) from public,anon;
grant execute on function public.request_school_access(text,text),public.school_access_inbox(),
 public.review_school_access(uuid,boolean),public.admin_account_directory(integer) to authenticated;

-- Manual grants also resolve any pending request for that account and school.
create function directory_private.close_granted_request() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 update directory_private.access_requests set status='approved',decided_by=auth.uid()
 where applicant=new.user_id and lower(school)=lower(new.school) and requested_role=tg_argv[0] and status='pending';
 return new;
end $$;
revoke all on function directory_private.close_granted_request() from public,anon,authenticated;
create trigger close_director_request after insert on directory_private.school_directors
 for each row execute function directory_private.close_granted_request('director');
create trigger close_scorer_request after insert on public.official_scorekeepers
 for each row execute function directory_private.close_granted_request('scorer');

create or replace function directory_private.verify_school_listing(listing_type text,listing_id uuid,verified boolean)
returns void language plpgsql security definer set search_path='' as $$
declare staff boolean:=coalesce(auth.jwt()->'app_metadata'->>'lls_staff'='true',false);
begin
 if auth.uid() is null then raise exception 'Sign in required.' using errcode='42501'; end if;
 if listing_type='brand' and staff then
  update public.shared_team_brands set official=verified where id=listing_id and published;
 elsif listing_type='roster' then
  update public.shared_season_rosters r set official=verified
  where r.id=listing_id and r.published and (staff or exists(
    select from public.official_scorekeepers k where k.user_id=auth.uid() and lower(trim(k.school))=r.team_key
  ));
 else raise exception 'Staff access required.' using errcode='42501'; end if;
 if not found then raise exception 'No public listing available for this assignment.' using errcode='42501'; end if;
end $$;

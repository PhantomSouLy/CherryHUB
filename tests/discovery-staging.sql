-- Disposable staging clone ONLY, after applying the migration. Roll back all fixtures.
begin;
do $$
declare s integer; a uuid; k text; doc jsonb; report jsonb; n integer;
begin
 select user_id into strict a from public.gacha_admins limit 1;
 perform set_config('request.jwt.claim.sub',a::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a)::text,true);
 -- Reuse the active season on staging to respect its unique status constraint.
 select season into strict s from public.gacha_seasons where status='active' for update;
 if exists(select from public.gacha_collections where season=s) or exists(select from cherry_discovery.events where season=s)
 then raise exception 'Fixture requires an empty active staging season with a catalog'; end if;
 select count(*) into n from public.gacha_cards where season=s and active and card_id in (1,2);
 assert n=2,'Need active cards 1 and 2';
 report:=public.discovery_admin(s,'read');
 assert report->>'percent'='0' or (report->>'percent')::numeric=0;
 assert not public.discovery_visible(s,1);
 select x into doc from jsonb_array_elements(public.discovery_catalog()) x where (x->>'season')::int=s;
 assert not exists(select from jsonb_array_elements(doc->'cards') c where c-'stars'-'hidden'<>'{}'::jsonb);
 perform public.discovery_admin(s,'reveal','{"id":1}');
 assert public.discovery_visible(s,1);
 assert (public.discovery_admin(s,'read')->>'found')::int=0;
 perform public.discovery_admin(s,'restore');
 assert not public.discovery_visible(s,1);
 k:=public.discovery_admin(s,'key')->>'key';
 assert not public.discovery_open(s-1,1,k,'1','A',now(),'normal');
 assert not public.discovery_open(s,1,repeat('0',64),'1','A',now(),'normal');
 assert public.discovery_open(s,1,k,'1','A',now(),'normal');
 assert public.discovery_open(s,1,k,'2','B',now(),'premium');
 assert public.discovery_open(s,2,k,'2','B',now(),'premium');
 perform public.discovery_admin(s,'all');
 perform public.discovery_admin(s,'restore');
 report:=public.discovery_admin(s,'sync');
 assert (report->>'found')::int=2;
 assert report#>>'{events,0,display_name}'='A';
 assert jsonb_array_length(report->'leaders')=2;
 perform public.discovery_admin(s,'disable_key');
 assert not public.discovery_open(s,1,k,'1','A',now(),'normal');
end $$;
rollback;

-- Apply once to a staging clone first. No changes to historical seasons.
begin;
do $guard$ begin
 if (select md5(prosrc) from pg_proc where oid='public.gacha_rollover(uuid,integer,integer,text,jsonb)'::regprocedure)
 is distinct from '06d16e92b26f70e4e3e0313222a1e252' then raise exception 'Rebase discovery on current rollover first'; end if;
end $guard$;
create schema cherry_discovery;
revoke all on schema cherry_discovery from public,anon,authenticated;
create table cherry_discovery.settings(
 season integer primary key references public.gacha_seasons,
 enabled boolean not null default true,
 progress boolean not null default true,
 show_first boolean not null default true,
 recent boolean not null default true,
 board boolean not null default false,
 reveal_end boolean not null default false
);
create table cherry_discovery.events(
 season integer references cherry_discovery.settings,
 card_id integer not null,
 source text not null check(source in ('baseline','snapshot','normal','premium')),
 observed_at timestamptz not null default statement_timestamp(),
 opened_at timestamptz, twitch_id text, display_name text,
 primary key(season,card_id),
 check ((source in ('normal','premium')) = (twitch_id is not null and opened_at is not null and display_name is not null))
);
create table cherry_discovery.reveals(
 season integer references cherry_discovery.settings, card_id integer,
 primary key(season,card_id)
);
create table cherry_discovery.keys(
 season integer primary key references cherry_discovery.settings, digest bytea not null unique
);
create table cherry_discovery.art(
 season integer references cherry_discovery.settings, card_id integer,
 source text not null, webp bytea not null, primary key(season,card_id)
);
revoke all on all tables in schema cherry_discovery from public,anon,authenticated;

create function cherry_discovery.start_season() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.status in ('draft','active') then
  insert into cherry_discovery.settings(season) values(new.season) on conflict do nothing;
 elsif new.status='archived' then
  delete from cherry_discovery.keys where season=new.season;
 end if;
 return new;
end $$;
create trigger discovery_season after insert or update of status on public.gacha_seasons
 for each row execute function cherry_discovery.start_season();
insert into cherry_discovery.settings(season)
 select season from public.gacha_seasons where status in ('active','draft');

-- Same transaction as accepted auto/manual imports. Never infer identities from a snapshot.
create function cherry_discovery.observe() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into cherry_discovery.events(season,card_id,source)
 select distinct n.season,n.card_id,'snapshot' from incoming n
 join public.gacha_seasons s using(season)
 join public.gacha_cards c using(season,card_id)
 where s.status='active' and c.active and n.copies>0
 on conflict do nothing;
 return null;
end $$;
create trigger discovery_insert after insert on public.gacha_collections
 referencing new table as incoming for each statement execute function cherry_discovery.observe();
create trigger discovery_update after update on public.gacha_collections
 referencing new table as incoming for each statement execute function cherry_discovery.observe();
insert into cherry_discovery.events(season,card_id,source)
 select distinct n.season,n.card_id,'baseline' from public.gacha_collections n
 join public.gacha_seasons s using(season) join public.gacha_cards c using(season,card_id)
 where s.status='active' and n.copies>0 and c.active on conflict do nothing;

create function public.discovery_visible(p_season int,p_card int) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select from public.gacha_seasons s left join cherry_discovery.settings d using(season)
 where s.season=p_season and s.status in ('active','archived') and
 ((s.status='archived' and (d.season is null or d.reveal_end)) or not d.enabled
 or exists(select from cherry_discovery.events e where e.season=p_season and e.card_id=p_card)
 or exists(select from cherry_discovery.reveals r where r.season=p_season and r.card_id=p_card)))
$$;
alter policy gacha_card_public on public.gacha_cards using(active and public.discovery_visible(season,card_id));

-- Keep the original ranking view security-invoker and its full denominator under RLS.
create function public.discovery_size(p_season int) returns bigint
language sql stable security definer set search_path='' as $$
 select count(*) from public.gacha_cards c join public.gacha_seasons s using(season)
 where c.season=p_season and c.active and s.status in ('active','archived')
$$;
create or replace view public.gacha_public_rankings with (security_invoker=true) as
 SELECT c.season,
    c.username,
    u.display_name,
    sum(c.copies) AS total,
    (count(*))::integer AS unique_cards,
    round(((100.0 * (count(*))::numeric) / (NULLIF(public.discovery_size(c.season), 0))::numeric), 2) AS completion,
    rank() OVER (PARTITION BY c.season ORDER BY (sum(c.copies)) DESC, c.username) AS rank,
    COALESCE(sum(c.copies) FILTER (WHERE (k.stars = 1)), (0)::bigint) AS stars1,
    COALESCE(sum(c.copies) FILTER (WHERE (k.stars = 2)), (0)::bigint) AS stars2,
    COALESCE(sum(c.copies) FILTER (WHERE (k.stars = 3)), (0)::bigint) AS stars3,
    COALESCE(sum(c.copies) FILTER (WHERE (k.stars = 4)), (0)::bigint) AS stars4,
    COALESCE(sum(c.copies) FILTER (WHERE (k.stars = 5)), (0)::bigint) AS stars5,
    COALESCE(sum(c.copies) FILTER (WHERE (k.stars = 6)), (0)::bigint) AS stars6
   FROM ((public.gacha_collections c
     JOIN public.gacha_collectors u USING (username))
     JOIN public.gacha_cards k ON (((k.season = c.season) AND (k.card_id = c.card_id) AND k.active)))
  GROUP BY c.season, c.username, u.display_name;

create function cherry_discovery.leaders(p_season int) returns jsonb
language sql stable set search_path='' as $$
 with counts as (
 select e.twitch_id,c.stars,count(*) as n
 from cherry_discovery.events e join public.gacha_cards c using(season,card_id)
 where e.season=p_season and e.twitch_id is not null and c.active group by 1,2
 ), scores as (
 select twitch_id,sum(n) as total,jsonb_object_agg(stars,n) as rarity from counts group by twitch_id
 ), ranked as (
 select rank() over(order by total desc) as rank,total,rarity,
 (select display_name from cherry_discovery.events e where e.season=p_season and e.twitch_id=s.twitch_id
 order by observed_at desc,card_id limit 1) as name from scores s
 )
 select coalesce(jsonb_agg(to_jsonb(r) order by rank,name),'[]') from ranked r
$$;
create function cherry_discovery.report(p_season int) returns jsonb
language sql stable set search_path='' as $$
 with counts as (
 select c.stars,count(*) total,count(e.card_id) found from public.gacha_cards c
 left join cherry_discovery.events e using(season,card_id) where c.season=p_season and c.active group by c.stars
 )
 select jsonb_build_object('season',p_season,
 'settings',(select to_jsonb(d) from cherry_discovery.settings d where season=p_season),
 'total',coalesce(sum(total),0),'found',coalesce(sum(found),0),
 'percent',coalesce(round(100*sum(found)/nullif(sum(total),0),2),0),
 'rarity',coalesce(jsonb_agg(to_jsonb(counts) order by stars),'[]'),
 'events',coalesce((select jsonb_agg(to_jsonb(e) order by card_id) from cherry_discovery.events e where season=p_season),'[]'),
 'manual',coalesce((select jsonb_agg(card_id order by card_id) from cherry_discovery.reveals where season=p_season),'[]'),
 'private_images',coalesce((select jsonb_agg(a.card_id order by a.card_id) from cherry_discovery.art a join public.gacha_cards c using(season,card_id) where a.season=p_season and a.source=c.source_image),'[]'),
 'leaders',cherry_discovery.leaders(p_season)) from counts
$$;

-- One consistent read. Hidden placeholders are deliberately unordered by card ID.
create function public.discovery_catalog() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('season',s.season,'status',s.status,
 'settings',case when d.enabled then to_jsonb(d) end,
 'leaders',case when d.enabled and d.board then cherry_discovery.leaders(s.season) end,
 'cards',coalesce((
 select jsonb_agg(case when x.visible then jsonb_build_object(
 'card_id',x.card_id,'name',x.name,'stars',x.stars,'source_image',x.source_image,
 'image_path',x.image_path,'thumbnail_path',x.thumbnail_path,
 'chance',coalesce(100*x.weight/nullif(x.sum_weight,0),0),
 'found',d.enabled and e.card_id is not null,
 'kind',case when d.enabled then e.source end,
 'at',case when d.enabled and (d.recent or d.show_first) and e.source<>'baseline' then coalesce(e.opened_at,e.observed_at) end,
 'first',case when d.enabled and d.show_first then e.display_name end)
 else jsonb_build_object('hidden',true,'stars',x.stars) end
 order by x.visible desc,case when x.visible then x.card_id else x.stars end)
 from (select c.*,sum(weight) over() sum_weight,public.discovery_visible(c.season,c.card_id) as visible
 from public.gacha_cards c where c.season=s.season and active) x
 left join cherry_discovery.events e using(season,card_id)
 ),'[]')) order by s.season),'[]')
 from public.gacha_seasons s left join cherry_discovery.settings d using(season)
 where s.status in ('active','archived')
$$;

create function public.discovery_admin(p_season int,p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare state text; raw bytea; token text;
begin
 if not exists(select from public.gacha_admins where user_id=auth.uid()) then raise exception 'admin_required'; end if;
 select status into state from public.gacha_seasons where season=p_season for update;
 if not found or not exists(select from cherry_discovery.settings where season=p_season) then raise exception 'unknown season'; end if;
 if p_action in ('read','recalculate','export') then return cherry_discovery.report(p_season); end if;
 if state<>'active' then raise exception 'active season required'; end if;
 case p_action
 when 'settings' then
  update cherry_discovery.settings set enabled=(p_data->>'enabled')::boolean,progress=(p_data->>'progress')::boolean,
  show_first=(p_data->>'show_first')::boolean,recent=(p_data->>'recent')::boolean,
  board=(p_data->>'board')::boolean,reveal_end=(p_data->>'reveal_end')::boolean where season=p_season;
 when 'reveal','all' then
  insert into cherry_discovery.reveals select season,card_id from public.gacha_cards
  where season=p_season and active and (p_action='all' or card_id=(p_data->>'id')::int) on conflict do nothing;
 when 'restore' then delete from cherry_discovery.reveals where season=p_season;
 when 'sync' then
  insert into cherry_discovery.events(season,card_id,source)
  select distinct n.season,n.card_id,'snapshot' from public.gacha_collections n join public.gacha_cards c using(season,card_id)
  where n.season=p_season and n.copies>0 and c.active on conflict do nothing;
 when 'key' then
  token:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
  insert into cherry_discovery.keys values(p_season,sha256(convert_to(token,'UTF8')))
  on conflict(season) do update set digest=excluded.digest;
  return jsonb_build_object('key',token);
 when 'disable_key' then delete from cherry_discovery.keys where season=p_season;
 when 'archive' then
  raw:=decode(p_data->>'webp','base64');
  if length(raw) not between 24 and 1048576 or substring(raw from 1 for 4)<>convert_to('RIFF','UTF8')
   or substring(raw from 9 for 4)<>convert_to('WEBP','UTF8') then raise exception 'invalid webp'; end if;
  insert into cherry_discovery.art select season,card_id,source_image,raw from public.gacha_cards
   where season=p_season and active and card_id=(p_data->>'id')::integer and source_image=p_data->>'source'
   on conflict(season,card_id) do update set source=excluded.source,webp=excluded.webp;
  if not found then raise exception 'card changed'; end if;
 else raise exception 'unknown action';
 end case;
 return cherry_discovery.report(p_season);
end $$;

create function public.discovery_art(p_season int,p_card int) returns text
language sql stable security definer set search_path='' as $$
 select encode(webp,'base64') from cherry_discovery.art a join public.gacha_cards c using(season,card_id)
 where a.season=p_season and a.card_id=p_card and c.active and c.source_image=a.source
 and (public.discovery_visible(p_season,p_card) or exists(select from public.gacha_admins where user_id=auth.uid()))
$$;

-- Dedicated private widget token. Never accepts an Auto Sync key or modifies ownership.
create function public.discovery_open(p_season int,p_card int,p_key text,p_twitch text,p_name text,
 p_at timestamptz,p_source text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if coalesce(p_key,'') !~ '^[0-9a-f]{64}$' or not exists(select from cherry_discovery.keys
 where season=p_season and digest=sha256(convert_to(p_key,'UTF8'))) then return false; end if;
 perform 1 from public.gacha_seasons where season=p_season and status='active' for update;
 if not found or not exists(select from cherry_discovery.keys where season=p_season and digest=sha256(convert_to(p_key,'UTF8')))
 or coalesce(p_twitch,'') !~ '^[1-9][0-9]{0,19}$' or length(btrim(coalesce(p_name,''))) not between 1 and 64
 or p_at is null or p_at not between clock_timestamp()-interval '10 minutes' and clock_timestamp()+interval '30 seconds'
 or coalesce(p_source,'') not in ('normal','premium')
 or not exists(select from public.gacha_cards where season=p_season and card_id=p_card and active)
 then return false; end if;
 insert into cherry_discovery.events(season,card_id,source,opened_at,twitch_id,display_name)
 values(p_season,p_card,p_source,p_at,p_twitch,btrim(p_name)) on conflict do nothing;
 return true;
end $$;

revoke all on function public.discovery_admin(int,text,jsonb) from public,anon,authenticated;
grant execute on function public.discovery_admin(int,text,jsonb) to authenticated;
revoke all on function public.discovery_open(int,int,text,text,text,timestamptz,text) from public,anon,authenticated;
grant execute on function public.discovery_open(int,int,text,text,text,timestamptz,text) to anon;
grant execute on function public.discovery_catalog(), public.discovery_art(int,int),
 public.discovery_visible(int,int), public.discovery_size(int) to anon,authenticated;
grant usage on schema cherry_discovery to service_role;
grant select on all tables in schema cherry_discovery to service_role;
grant execute on function cherry_discovery.report(int),cherry_discovery.leaders(int) to service_role;

-- Preserve the audited rollover, including locks, raw snapshot checks and key revocation.
-- Accept private WebPs as an alternative to public GitHub assets and freeze the report.
create or replace function public.gacha_rollover(p_actor uuid,p_old integer,p_number integer,p_title text,p_manifest jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $roll$
declare s public.gacha_seasons%rowtype; new_id integer; norm jsonb; source jsonb; images jsonb; backup_id uuid; snapshot jsonb; n integer; total bigint;
begin
 if not exists(select 1 from public.gacha_admins where user_id=p_actor) then raise exception 'admin_required'; end if;
 if p_number is null or p_number<1 or p_number>9999 or length(btrim(coalesce(p_title,''))) not between 1 and 100 then raise exception 'invalid_new_season'; end if;
 new_id:=p_number+2;
 perform pg_advisory_xact_lock(174529,1);
 -- Same lock order as auto ingest.
 perform 1 from public.gacha_auto_bridge where season=p_old for update;
 select * into s from public.gacha_seasons where season=p_old and status='active' for update;
 if not found then raise exception 'old_season_not_active'; end if;
 if new_id<=p_old or exists(select 1 from public.gacha_seasons where season=new_id or status='draft') then raise exception 'season_number_already_used_or_not_forward'; end if;
 if s.last_sync_at is null or s.last_sync_at<now()-interval '15 minutes' then raise exception 'fresh_sync_required'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('username',username,'card_id',card_id,'copies',copies) order by username,card_id),'[]'::jsonb),count(distinct username),coalesce(sum(copies),0) into norm,n,total from public.gacha_collections where season=p_old;
 if total=0 then raise exception 'empty_collection'; end if;
 select q.payload into source from (
 select latest_payload payload,last_received_at at from public.gacha_auto_bridge where season=p_old
 union all select b.snapshot,b.created_at from public.gacha_backups b where b.season=p_old and b.snapshot->>'scope' in ('streamelements_manual_source','streamelements_auto_daily')
 ) q where q.payload->'normalized'=norm and q.at>=s.last_sync_at-interval '2 seconds' order by q.at desc limit 1;
 if source is null or jsonb_typeof(source->'revealedCardsByUser') is distinct from 'object' or jsonb_typeof(source->'revealedCountsByUser') is distinct from 'object' then raise exception 'matching_raw_snapshot_required'; end if;
 if jsonb_typeof(p_manifest) is distinct from 'object' then raise exception 'image_manifest_missing'; end if;
 if not exists(select 1 from public.gacha_cards where season=p_old and active) or exists(select 1 from public.gacha_cards c where c.season=p_old and c.active and not exists(select from cherry_discovery.art a where a.season=c.season and a.card_id=c.card_id and a.source=c.source_image) and (
  (p_manifest->(c.season::text||':'||lpad(c.card_id::text,3,'0'))->>'source') is distinct from c.source_image or
  (p_manifest->(c.season::text||':'||lpad(c.card_id::text,3,'0'))->>'path') is distinct from ('/gacha/assets/cards/season-'||c.season||'/'||lpad(c.card_id::text,3,'0')||'.webp') or
  coalesce(p_manifest->(c.season::text||':'||lpad(c.card_id::text,3,'0'))->>'sha256','') !~ '^[a-f0-9]{64}$'
 )) then raise exception 'image_archive_incomplete'; end if;
 select jsonb_object_agg(c.card_id::text,coalesce(
 (select jsonb_build_object('private',true,'source',a.source,'sha256',encode(sha256(a.webp),'hex'),'bytes',length(a.webp))
 from cherry_discovery.art a where a.season=c.season and a.card_id=c.card_id and a.source=c.source_image),
 p_manifest->(c.season::text||':'||lpad(c.card_id::text,3,'0')))) into images from public.gacha_cards c where c.season=p_old and c.active;
 snapshot:=jsonb_build_object('schema_version',3,'discovery',cherry_discovery.report(p_old),'scope','final_season','archiveSeason',p_old-2,'season',to_jsonb(s)||jsonb_build_object('status','archived','finalized_at',now()),'created_at',now(),'cards',(select jsonb_agg(to_jsonb(c) order by card_id) from public.gacha_cards c where season=p_old),'images',images,'collections',norm,'collectors',(select jsonb_agg(to_jsonb(u) order by username) from public.gacha_collectors u where exists(select 1 from public.gacha_collections c where c.season=p_old and c.username=u.username)),'leaderboard',(select jsonb_agg(to_jsonb(r) order by rank) from public.gacha_public_rankings r where season=p_old),'raw_source',source);
 insert into public.gacha_backups(season,kind,snapshot,created_by) values(p_old,'final',snapshot,p_actor) returning id into backup_id;
 update public.gacha_auto_bridge set enabled=false where season=p_old;
 update public.gacha_seasons set status='archived',finalized_at=now() where season=p_old;
 insert into public.gacha_seasons(season,title,status) values(new_id,btrim(p_title),'draft');
 return jsonb_build_object('ok',true,'backup_id',backup_id,'archived',p_old-2,'new_season',p_number,'users',n,'total',total);
end; 
$roll$;
commit;

begin;

-- One Google location can be connected to only one Chick Buck branch.
create unique index if not exists one_google_location_per_shop
  on public.google_business_profiles(location_name) where connected=true;

-- Keep the most recent Google aggregate for each branch/day while preserving
-- existing snapshots and manual entries. Older API snapshots remain intact.
alter table public.review_snapshots add column if not exists google_sync_day date;
create unique index if not exists one_google_snapshot_per_shop_day
  on public.review_snapshots(shop_id, google_sync_day)
  where source = 'google_api' and google_sync_day is not null;

alter table public.google_business_profiles
  add column if not exists connection_status text not null default 'connected'
  check (connection_status in ('connected','expired','disconnected','unmapped','error'));
update public.google_business_profiles set connection_status=case when connected then 'connected' else 'disconnected' end;

create table if not exists public.google_sync_runs (
  id uuid primary key,
  shop_id uuid not null references public.shops(id) on delete cascade,
  initiated_by uuid references public.users(id) on delete set null,
  status text not null check (status in ('started','success','failed')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  total_reviews integer check (total_reviews is null or total_reviews >= 0),
  average_rating numeric(3,2) check (average_rating is null or average_rating between 1 and 5),
  error_code text check (error_code is null or error_code in ('authorization_expired','location_unavailable','google_unavailable','invalid_response','database_error'))
);
create index if not exists google_sync_runs_shop_time on public.google_sync_runs(shop_id,started_at desc);
alter table public.google_sync_runs enable row level security;
revoke all on public.google_sync_runs from anon, authenticated;
grant all on public.google_sync_runs to service_role;

-- A short lease prevents overlapping scheduled runs across serverless instances.
create table if not exists public.google_sync_lock (
  id boolean primary key default true check(id),
  lease_token uuid,
  locked_until timestamptz
);
insert into public.google_sync_lock(id) values(true) on conflict(id) do nothing;
alter table public.google_sync_lock enable row level security;
revoke all on public.google_sync_lock from anon, authenticated;
grant all on public.google_sync_lock to service_role;

create or replace function public.acquire_google_sync_lock(p_token uuid)
returns boolean language plpgsql security definer set search_path=public as $$
begin
 update public.google_sync_lock set lease_token=p_token,locked_until=now()+interval '10 minutes'
 where id=true and (locked_until is null or locked_until<now());
 return found;
end $$;
create or replace function public.release_google_sync_lock(p_token uuid)
returns void language sql security definer set search_path=public as $$
 update public.google_sync_lock set lease_token=null,locked_until=null where id=true and lease_token=p_token;
$$;
revoke all on function public.acquire_google_sync_lock(uuid),public.release_google_sync_lock(uuid) from public,anon,authenticated;
grant execute on function public.acquire_google_sync_lock(uuid),public.release_google_sync_lock(uuid) to service_role;

-- Transactional mapping guarantees the token and branch-location assignment
-- cannot be left half-updated, and the unique index closes concurrent races.
create or replace function public.map_google_location(p_source uuid,p_shop uuid,p_location text)
returns void language plpgsql security definer set search_path=public as $$
declare encrypted text;
begin
 if not exists(select 1 from public.shops where id=p_source and active) then raise exception 'Source branch unavailable'; end if;
 select encrypted_refresh_token into encrypted from public.google_credentials where shop_id=p_source;
 if encrypted is null then raise exception 'Connect Google first'; end if;
 if not exists(select 1 from public.shops where id=p_shop and active) then raise exception 'Branch unavailable'; end if;
 if exists(select 1 from public.google_business_profiles where location_name=p_location and shop_id<>p_shop and connected=true) then
   raise exception 'Google location already assigned';
 end if;
 insert into public.google_credentials(shop_id,encrypted_refresh_token,updated_at)
 values(p_shop,encrypted,now()) on conflict(shop_id) do update set encrypted_refresh_token=excluded.encrypted_refresh_token,updated_at=now();
 insert into public.google_business_profiles(shop_id,location_name,connected,last_synced_at,connection_status)
 values(p_shop,p_location,true,null,'connected')
 on conflict(shop_id) do update set location_name=excluded.location_name,connected=true,last_synced_at=null,connection_status='connected';
end $$;
revoke all on function public.map_google_location(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.map_google_location(uuid,uuid,text) to service_role;

create or replace function public.complete_google_sync(
  p_id uuid,p_shop uuid,p_actor uuid,p_total integer,p_rating numeric,p_day date,p_location text
) returns void language plpgsql security definer set search_path=public as $$
begin
 if p_total<0 or (p_rating is not null and (p_rating<1 or p_rating>5)) then raise exception 'Invalid Google review totals'; end if;
 if not exists(select 1 from public.google_business_profiles where shop_id=p_shop and connected=true and location_name=p_location) then raise exception 'Google branch mapping changed during sync'; end if;
 insert into public.review_snapshots(shop_id,total_reviews,average_rating,source,note,recorded_by,google_sync_day)
 values(p_shop,p_total,p_rating,'google_api','Google Business Profile aggregate',p_actor,p_day)
 on conflict(shop_id,google_sync_day) where source='google_api' and google_sync_day is not null
 do update set total_reviews=excluded.total_reviews,average_rating=excluded.average_rating,
   note=excluded.note,recorded_by=excluded.recorded_by,created_at=now();
 update public.google_sync_runs set status='success',finished_at=now(),total_reviews=p_total,
   average_rating=p_rating,error_code=null where id=p_id;
 update public.google_business_profiles set last_synced_at=now(),connected=true,connection_status='connected' where shop_id=p_shop;
end $$;
revoke all on function public.complete_google_sync(uuid,uuid,uuid,integer,numeric,date,text) from public,anon,authenticated;
grant execute on function public.complete_google_sync(uuid,uuid,uuid,integer,numeric,date,text) to service_role;

create or replace function public.fail_google_sync(p_id uuid,p_shop uuid,p_code text,p_expired boolean default false,p_location text default null)
returns void language plpgsql security definer set search_path=public as $$
begin
 update public.google_sync_runs set status='failed',finished_at=now(),error_code=p_code where id=p_id;
 if p_expired then
   update public.google_business_profiles set connected=false,connection_status='expired' where shop_id=p_shop and (p_location is null or location_name=p_location);
 elsif p_code='location_unavailable' then
   update public.google_business_profiles set connection_status='error' where shop_id=p_shop and (p_location is null or location_name=p_location);
 end if;
end $$;
revoke all on function public.fail_google_sync(uuid,uuid,text,boolean,text) from public,anon,authenticated;
grant execute on function public.fail_google_sync(uuid,uuid,text,boolean,text) to service_role;

-- Do not leave Google aggregates in the general-purpose audit trail.
create or replace function public.audit_change() returns trigger language plpgsql security definer set search_path=public as $$
declare oldj jsonb; newj jsonb; sid uuid;
begin
 if TG_OP!='INSERT' then oldj=to_jsonb(old); end if;
 if TG_OP!='DELETE' then newj=to_jsonb(new); end if;
 if TG_TABLE_NAME='shops' then sid=coalesce(newj->>'id',oldj->>'id')::uuid;
 else sid=coalesce(newj->>'shop_id',oldj->>'shop_id')::uuid; end if;
 if TG_TABLE_NAME='review_snapshots' and coalesce(newj->>'source',oldj->>'source')='google_api' then
   oldj=oldj-'total_reviews'-'average_rating'; newj=newj-'total_reviews'-'average_rating';
 end if;
 insert into public.audit_logs(shop_id,actor_id,action,entity,entity_id,before_data,after_data)
 values(sid,coalesce(auth.uid(),(newj->>'recorded_by')::uuid),TG_OP,TG_TABLE_NAME,coalesce(newj->>'id',oldj->>'id',sid::text),oldj,newj);
 return coalesce(new,old);
end $$;
revoke all on function public.audit_change() from public,anon,authenticated;
-- Remove aggregate values already present in audit copies, while keeping the audit event itself.
update public.audit_logs set before_data=before_data-'total_reviews'-'average_rating',after_data=after_data-'total_reviews'-'average_rating'
where entity='review_snapshots' and (before_data->>'source'='google_api' or after_data->>'source'='google_api');

commit;

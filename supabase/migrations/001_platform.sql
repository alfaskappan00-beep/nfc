begin;
create extension if not exists pgcrypto;
create table public.shops (
 id uuid primary key default gen_random_uuid(), name text not null check(length(name) between 2 and 100),
 slug text not null unique check(slug ~ '^[a-z0-9-]{3,80}$'), review_url text,
 color text not null default '#2563eb' check(color ~ '^#[a-fA-F0-9]{6}$'), active boolean not null default true,
 created_at timestamptz not null default now(),
 check(review_url is null or review_url ~ '^https://(search\.google\.com/local/writereview\?|g\.page/|maps\.app\.goo\.gl/|www\.google\.com/maps/)')
);
create table public.users (
 id uuid primary key references auth.users(id) on delete cascade, full_name text not null,
 role text not null check(role in ('super_admin','manager')), shop_id uuid references public.shops(id),
 active boolean not null default true, created_at timestamptz not null default now(),
 check(role = 'super_admin' or shop_id is not null)
);
create unique index one_manager_per_shop on public.users(shop_id) where role='manager' and active;
create view public.managers with (security_invoker=true) as select id,full_name,shop_id,active,created_at from public.users where role='manager';
create function public.is_admin() returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from public.users where id=auth.uid() and role='super_admin' and active)
$$;
create function public.can_read_shop(s uuid) returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from public.users where id=auth.uid() and active and (role='super_admin' or shop_id=s))
$$;
create table public.nfc_cards (
 id uuid primary key default gen_random_uuid(), shop_id uuid not null references public.shops(id),
 token uuid not null unique default gen_random_uuid(), label text not null, active boolean not null default true,
 replaced_by uuid references public.nfc_cards(id), created_at timestamptz not null default now(), unique(id,shop_id)
);
create unique index one_active_card_per_shop on public.nfc_cards(shop_id) where active;
create table public.nfc_events (
 id uuid primary key default gen_random_uuid(), shop_id uuid not null references public.shops(id), card_id uuid not null,
 session_id uuid not null, created_at timestamptz not null default now(), unique(card_id,session_id),
 foreign key(card_id,shop_id) references public.nfc_cards(id,shop_id)
);
create table public.review_link_clicks (
 id uuid primary key default gen_random_uuid(), shop_id uuid not null references public.shops(id), card_id uuid not null,
 session_id uuid not null, created_at timestamptz not null default now(), unique(card_id,session_id),
 foreign key(card_id,shop_id) references public.nfc_cards(id,shop_id)
);
create table public.google_business_profiles (
 shop_id uuid primary key references public.shops(id), location_name text not null check(location_name ~ '^accounts/[0-9]+/locations/[0-9]+$'),
 connected boolean not null default false, last_synced_at timestamptz, created_at timestamptz not null default now()
);
create table public.google_credentials (
 shop_id uuid primary key references public.shops(id), encrypted_refresh_token text not null, updated_at timestamptz not null default now()
);
create table public.review_snapshots (
 id uuid primary key default gen_random_uuid(), shop_id uuid not null references public.shops(id), total_reviews integer not null check(total_reviews>=0),
 average_rating numeric(3,2) check(average_rating between 1 and 5), source text not null check(source in ('manual','google_api')),
 note text not null check(length(note) between 3 and 500), recorded_by uuid references public.users(id), created_at timestamptz not null default now()
);
create table public.customer_feedback (
 id uuid primary key default gen_random_uuid(), shop_id uuid not null references public.shops(id), card_id uuid not null,
 session_id uuid not null, rating integer not null check(rating between 1 and 5), message text not null check(length(message)<=2000),
 created_at timestamptz not null default now(), unique(card_id,session_id), foreign key(card_id,shop_id) references public.nfc_cards(id,shop_id)
);
create table public.performance_categories (
 id uuid primary key default gen_random_uuid(), code text not null unique check(code in ('service','training','audit','satisfaction','presentation','compliance')),
 name text not null, points integer not null check(points between 0 and 1000), active boolean not null default true
);
create table public.performance_events (
 id uuid primary key default gen_random_uuid(), shop_id uuid not null references public.shops(id), manager_id uuid not null references public.users(id),
 category_id uuid not null references public.performance_categories(id), score numeric not null check(score between 0 and 100),
 note text not null check(length(note) between 3 and 2000), recorded_by uuid not null references public.users(id),
 request_id uuid not null unique, created_at timestamptz not null default now(), unique(id,shop_id)
);
create table public.points_ledger (
 id uuid primary key default gen_random_uuid(), shop_id uuid not null references public.shops(id), event_id uuid not null,
 manager_id uuid not null references public.users(id), points integer not null, reason text not null,
 recorded_by uuid not null references public.users(id), created_at timestamptz not null default now(),
 reversal_of uuid unique references public.points_ledger(id), foreign key(event_id,shop_id) references public.performance_events(id,shop_id)
);
create unique index one_award_per_event on public.points_ledger(event_id) where reversal_of is null;
create table public.monthly_reports (
 id uuid primary key default gen_random_uuid(), shop_id uuid not null references public.shops(id), month date not null,
 payload jsonb not null, generated_by uuid references public.users(id), created_at timestamptz not null default now(), unique(shop_id,month)
);
create table public.audit_logs (
 id bigint generated always as identity primary key, shop_id uuid references public.shops(id), actor_id uuid,
 action text not null, entity text not null, entity_id text, before_data jsonb, after_data jsonb, created_at timestamptz not null default now()
);
create table public.rate_limits (key text primary key, hits integer not null, window_start timestamptz not null);
create index on public.nfc_events(shop_id,created_at);
create index on public.review_link_clicks(shop_id,created_at);
create index on public.review_snapshots(shop_id,created_at desc);
create index on public.points_ledger(shop_id,created_at);
create index on public.customer_feedback(shop_id,created_at);
create index on public.performance_events(shop_id,created_at);

alter table public.users enable row level security;
create policy user_read on public.users for select to authenticated using (id=auth.uid() or public.is_admin());
create policy user_manage on public.users for all to authenticated using(public.is_admin()) with check(public.is_admin());
alter table public.shops enable row level security;
create policy shop_read on public.shops for select to authenticated using(public.can_read_shop(id));
create policy shop_manage on public.shops for all to authenticated using(public.is_admin()) with check(public.is_admin());
do $$ declare t text; begin
 foreach t in array array['nfc_cards','nfc_events','review_link_clicks','google_business_profiles','review_snapshots','customer_feedback','performance_events','points_ledger','monthly_reports'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('create policy scoped_read on public.%I for select to authenticated using(public.can_read_shop(shop_id))',t);
 end loop;
 foreach t in array array['nfc_cards','google_business_profiles'] loop
 execute format('create policy admin_write on public.%I for all to authenticated using(public.is_admin()) with check(public.is_admin())',t);
 end loop;
end $$;
alter table public.performance_categories enable row level security;
create policy category_read on public.performance_categories for select to authenticated using(exists(select 1 from public.users where id=auth.uid() and active));
create policy category_manage on public.performance_categories for all to authenticated using(public.is_admin()) with check(public.is_admin());
alter table public.audit_logs enable row level security;
create policy audit_read on public.audit_logs for select to authenticated using(public.is_admin());
alter table public.rate_limits enable row level security;
alter table public.google_credentials enable row level security;

create function public.audit_change() returns trigger language plpgsql security definer set search_path=public as $$
declare oldj jsonb; newj jsonb; sid uuid;
begin
 if TG_OP!='INSERT' then oldj=to_jsonb(old); end if;
 if TG_OP!='DELETE' then newj=to_jsonb(new); end if;
 if TG_TABLE_NAME='shops' then sid=coalesce(newj->>'id',oldj->>'id')::uuid;
 else sid=coalesce(newj->>'shop_id',oldj->>'shop_id')::uuid; end if;
 insert into public.audit_logs(shop_id,actor_id,action,entity,entity_id,before_data,after_data)
 values(sid,coalesce(auth.uid(),(newj->>'recorded_by')::uuid),TG_OP,TG_TABLE_NAME,coalesce(newj->>'id',oldj->>'id',sid::text),oldj,newj);
 return coalesce(new,old);
end $$;
do $$ declare t text; begin
 foreach t in array array['shops','users','nfc_cards','google_business_profiles','review_snapshots','performance_categories','performance_events','points_ledger','monthly_reports'] loop
 execute format('create trigger audit after insert or update or delete on public.%I for each row execute function public.audit_change()',t);
 end loop;
end $$;

create function public.award_points(p_shop uuid,p_category uuid,p_score numeric,p_note text,p_request uuid) returns uuid
language plpgsql security definer set search_path=public as $$
declare manager uuid; cat public.performance_categories; eid uuid;
begin
 if not public.is_admin() then raise exception 'Forbidden'; end if;
 select * into cat from public.performance_categories where id=p_category and active for share;
 if not found then raise exception 'Category unavailable'; end if;
 select id into manager from public.users where shop_id=p_shop and role='manager' and active for share;
 if manager is null then raise exception 'Assign an active manager first'; end if;
 insert into public.performance_events(shop_id,manager_id,category_id,score,note,recorded_by,request_id)
 values(p_shop,manager,p_category,p_score,p_note,auth.uid(),p_request) on conflict(request_id) do nothing returning id into eid;
 if eid is null then select id into eid from public.performance_events where request_id=p_request; return eid; end if;
 insert into public.points_ledger(shop_id,event_id,manager_id,points,reason,recorded_by)
 values(p_shop,eid,manager,round(cat.points*p_score/100),p_note,auth.uid()); return eid;
end $$;
create function public.reverse_points(p_id uuid,p_reason text) returns void language plpgsql security definer set search_path=public as $$
declare entry public.points_ledger;
begin
 if not public.is_admin() then raise exception 'Forbidden'; end if;
 if length(p_reason) not between 3 and 2000 then raise exception 'Reason required'; end if;
 select * into entry from public.points_ledger where id=p_id and reversal_of is null for update;
 if not found then raise exception 'Award not found'; end if;
 insert into public.points_ledger(shop_id,event_id,manager_id,points,reason,recorded_by,reversal_of)
 values(entry.shop_id,entry.event_id,entry.manager_id,-entry.points,p_reason,auth.uid(),entry.id);
end $$;
create function public.replace_card(p_shop uuid,p_label text) returns uuid language plpgsql security definer set search_path=public as $$
declare newid uuid; oldid uuid;
begin
 if not public.is_admin() then raise exception 'Forbidden'; end if;
 perform 1 from public.shops where id=p_shop for update;
 select id into oldid from public.nfc_cards where shop_id=p_shop and active;
 update public.nfc_cards set active=false where id=oldid;
 insert into public.nfc_cards(shop_id,label) values(p_shop,p_label) returning id into newid;
 update public.nfc_cards set replaced_by=newid where id=oldid;
 return newid;
end $$;

-- Server-only, atomic rate limiter. No raw IP addresses are stored.
create function public.consume_rate(p_key text,p_limit integer,p_seconds integer) returns boolean
language plpgsql security definer set search_path=public as $$
declare n integer;
begin
 insert into public.rate_limits(key,hits,window_start) values(p_key,1,now())
 on conflict(key) do update set hits=case when rate_limits.window_start<now()-make_interval(secs=>p_seconds) then 1 else rate_limits.hits+1 end,
 window_start=case when rate_limits.window_start<now()-make_interval(secs=>p_seconds) then now() else rate_limits.window_start end returning hits into n;
 delete from public.rate_limits where window_start<now()-interval '2 days';
 return n<=p_limit;
end $$;
create function public.record_public_event(p_token uuid,p_session uuid,p_kind text,p_rating integer default null,p_message text default '') returns void
language plpgsql security definer set search_path=public as $$
declare card public.nfc_cards;
begin
 select c.* into card from public.nfc_cards c join public.shops s on s.id=c.shop_id where c.token=p_token and c.active and s.active for share of c,s;
 if not found then raise exception 'Card unavailable'; end if;
 if p_kind='tap' then
 insert into public.nfc_events(shop_id,card_id,session_id) values(card.shop_id,card.id,p_session) on conflict(card_id,session_id) do nothing;
 elsif p_kind='click' then
 insert into public.review_link_clicks(shop_id,card_id,session_id) values(card.shop_id,card.id,p_session) on conflict(card_id,session_id) do nothing;
 elsif p_kind='feedback' then
 insert into public.customer_feedback(shop_id,card_id,session_id,rating,message) values(card.shop_id,card.id,p_session,p_rating,p_message) on conflict(card_id,session_id) do nothing;
 else raise exception 'Unknown event'; end if;
end $$;

create function public.dashboard(p_from timestamptz,p_to timestamptz) returns jsonb
language sql stable security invoker set search_path=public as $$
 select jsonb_build_object(
 'shops',coalesce((select jsonb_agg(x) from (
 select s.*, (select full_name from public.users u where u.shop_id=s.id and role='manager' and active limit 1) manager,
 (select count(*) from public.nfc_events e where e.shop_id=s.id and e.created_at>=p_from and e.created_at<p_to) taps,
 (select count(*) from public.nfc_events e where e.shop_id=s.id and e.created_at>=date_trunc('day',now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata') taps_today,
 (select count(*) from public.nfc_events e where e.shop_id=s.id and e.created_at>=date_trunc('month',now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata') taps_month,
 (select count(*) from public.review_link_clicks e where e.shop_id=s.id and e.created_at>=p_from and e.created_at<p_to) clicks,
 (select coalesce(sum(points),0) from public.points_ledger e where e.shop_id=s.id and e.created_at>=p_from and e.created_at<p_to) points,
 (select round(avg(rating),2) from public.customer_feedback e where e.shop_id=s.id and e.created_at>=p_from and e.created_at<p_to) satisfaction,
 (select to_jsonb(r) from public.review_snapshots r where r.shop_id=s.id and r.created_at<p_to order by r.created_at desc limit 1) review,
 (select total_reviews from public.review_snapshots r where r.shop_id=s.id and r.created_at<p_from order by r.created_at desc limit 1) review_baseline
 from public.shops s order by s.name) x),'[]'::jsonb),
 'daily',coalesce((select jsonb_agg(x) from (
 select to_char(created_at at time zone 'Asia/Kolkata','YYYY-MM-DD') AS "day", count(*) AS taps from public.nfc_events where created_at>=p_from and created_at<p_to group by 1 order by 1) x),'[]'::jsonb),
 'cards',coalesce((select jsonb_agg(c) from public.nfc_cards c),'[]'::jsonb),
 'categories',coalesce((select jsonb_agg(c order by c.name) from public.performance_categories c),'[]'::jsonb),
 'feedback',coalesce((select jsonb_agg(x) from (select * from public.customer_feedback where created_at>=p_from and created_at<p_to order by created_at desc limit 200) x),'[]'::jsonb),
 'ledger',coalesce((select jsonb_agg(x) from (select * from public.points_ledger where created_at>=p_from and created_at<p_to order by created_at desc limit 200) x),'[]'::jsonb),
 'snapshots',coalesce((select jsonb_agg(x) from (select * from public.review_snapshots where created_at>=p_from and created_at<p_to order by created_at desc limit 500) x),'[]'::jsonb),
 'profiles',coalesce((select jsonb_agg(x) from public.google_business_profiles x),'[]'::jsonb),
 'users',coalesce((select jsonb_agg(x) from public.users x),'[]'::jsonb),
 'audit',coalesce((select jsonb_agg(x) from (select * from public.audit_logs order by created_at desc limit 100) x),'[]'::jsonb)
 )
$$;
-- Intentionally exposes only a manager's own position to managers. Other shops' scores remain private.
create function public.leaderboard(p_month date) returns jsonb language sql stable security definer set search_path=public as $$
 with scores as (
 select u.id,u.full_name,u.shop_id,s.name shop_name,
 coalesce((select sum(l.points) from public.points_ledger l where l.manager_id=u.id and l.created_at>=p_month::timestamp at time zone 'Asia/Kolkata' and l.created_at<(p_month+interval '1 month')::timestamp at time zone 'Asia/Kolkata'),0) points,
 coalesce((select sum(l.points) from public.points_ledger l where l.manager_id=u.id and l.created_at>=(p_month-interval '1 month')::timestamp at time zone 'Asia/Kolkata' and l.created_at<p_month::timestamp at time zone 'Asia/Kolkata'),0) previous_points,
 (select round(avg(f.rating),2) from public.customer_feedback f where f.shop_id=u.shop_id and f.created_at>=p_month::timestamp at time zone 'Asia/Kolkata' and f.created_at<(p_month+interval '1 month')::timestamp at time zone 'Asia/Kolkata') satisfaction,
 (select round(avg(e.score),1) from public.performance_events e join public.performance_categories c on e.category_id=c.id where e.manager_id=u.id and c.code='audit' and e.created_at>=p_month::timestamp at time zone 'Asia/Kolkata' and e.created_at<(p_month+interval '1 month')::timestamp at time zone 'Asia/Kolkata') audit
 from public.users u join public.shops s on s.id=u.shop_id where u.role='manager' and u.active),
 ranked as (select *,dense_rank() over(order by points desc) rank from scores)
 select coalesce(jsonb_agg(r order by rank,full_name),'[]'::jsonb) from ranked r where public.is_admin() or (r.id=auth.uid() and public.can_read_shop(r.shop_id))
$$;
-- Remove default EXECUTE rights from all security-definer entry points.
revoke all on function public.consume_rate(text,integer,integer),public.record_public_event(uuid,uuid,text,integer,text),public.audit_change() from public,anon,authenticated;
grant execute on function public.consume_rate(text,integer,integer),public.record_public_event(uuid,uuid,text,integer,text) to service_role;
revoke all on function public.award_points(uuid,uuid,numeric,text,uuid),public.reverse_points(uuid,text),public.replace_card(uuid,text),public.dashboard(timestamptz,timestamptz),public.leaderboard(date),public.is_admin(),public.can_read_shop(uuid) from public,anon;
grant execute on function public.award_points(uuid,uuid,numeric,text,uuid),public.reverse_points(uuid,text),public.replace_card(uuid,text),public.dashboard(timestamptz,timestamptz),public.leaderboard(date),public.is_admin(),public.can_read_shop(uuid) to authenticated;
grant select on all tables in schema public to authenticated;
grant insert,update,delete on public.shops,public.users,public.nfc_cards,public.google_business_profiles,public.performance_categories to authenticated;
revoke all on public.google_credentials,public.rate_limits from anon,authenticated;
grant all on all tables in schema public to service_role;
grant usage,select on all sequences in schema public to service_role;
insert into public.performance_categories(code,name,points) values
 ('service','Customer service quality',100),('training','Training completion',60),('audit','Service quality audit',100),
 ('satisfaction','Independent satisfaction',80),('presentation','Store presentation',80),('compliance','Service procedures',60);
commit;

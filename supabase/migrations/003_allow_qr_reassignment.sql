-- Stable printed QR token -> current internal card. Old event rows stay
-- attached to their original card and branch when the QR is reassigned.
create table public.qr_links (
 token uuid primary key,
 card_id uuid unique references public.nfc_cards(id),
 created_at timestamptz not null default now()
);
alter table public.qr_links enable row level security;
insert into public.qr_links(token, card_id)
 select token, id from public.nfc_cards
 on conflict (token) do nothing;

create function public.create_qr(p_label text)
returns table(id uuid, token uuid)
language plpgsql security definer set search_path=public as $$
declare v_id uuid; v_token uuid;
begin
 if not public.is_admin() then raise exception 'Forbidden'; end if;
 if length(trim(p_label)) < 2 or length(trim(p_label)) > 100 then raise exception 'Invalid QR label'; end if;
 insert into public.nfc_cards(shop_id,label) values(null,trim(p_label)) returning nfc_cards.id,nfc_cards.token into v_id,v_token;
 insert into public.qr_links(token,card_id) values(v_token,v_id);
 return query select v_id,v_token;
end $$;

create function public.assign_qr(p_card uuid,p_shop uuid)
returns void language plpgsql security definer set search_path=public as $$
declare v_card public.nfc_cards; v_token uuid; v_new_card uuid;
begin
 if not public.is_admin() then raise exception 'Forbidden'; end if;
 if not exists(select 1 from public.shops where shops.id=p_shop and active) then raise exception 'Branch is unavailable'; end if;
 select * into v_card from public.nfc_cards where nfc_cards.id=p_card and active for update;
 if not found then raise exception 'QR code is inactive or unavailable'; end if;
 if v_card.shop_id=p_shop then return; end if;
 if v_card.shop_id is null then
  update public.nfc_cards set shop_id=p_shop where nfc_cards.id=p_card;
  return;
 end if;
 select token into v_token from public.qr_links where card_id=p_card for update;
 if v_token is null then raise exception 'QR link is unavailable'; end if;
 insert into public.nfc_cards(shop_id,label) values(p_shop,v_card.label) returning nfc_cards.id into v_new_card;
 update public.qr_links set card_id=v_new_card where token=v_token;
 update public.nfc_cards set active=false,replaced_by=v_new_card where nfc_cards.id=p_card;
end $$;

-- Public submissions resolve through the stable QR token to its current card.
create or replace function public.record_public_event(p_token uuid,p_session uuid,p_kind text,p_rating integer default null,p_message text default '')
returns void language plpgsql security definer set search_path=public as $$
declare card public.nfc_cards;
begin
 select c.* into card from public.qr_links q
 join public.nfc_cards c on c.id=q.card_id
 join public.shops s on s.id=c.shop_id
 where q.token=p_token and c.active and s.active
 for share of q,c,s;
 if not found then raise exception 'Card unavailable'; end if;
 if p_kind='tap' then
  insert into public.nfc_events(shop_id,card_id,session_id) values(card.shop_id,card.id,p_session) on conflict(card_id,session_id) do nothing;
 elsif p_kind='click' then
  insert into public.review_link_clicks(shop_id,card_id,session_id) values(card.shop_id,card.id,p_session) on conflict(card_id,session_id) do nothing;
 elsif p_kind='feedback' then
  insert into public.customer_feedback(shop_id,card_id,session_id,rating,message) values(card.shop_id,card.id,p_session,p_rating,p_message) on conflict(card_id,session_id) do nothing;
 else raise exception 'Unknown event'; end if;
end $$;

revoke all on table public.qr_links from public,anon,authenticated;
revoke all on function public.create_qr(text),public.assign_qr(uuid,uuid) from public,anon;
grant execute on function public.create_qr(text),public.assign_qr(uuid,uuid) to authenticated;
revoke all on function public.record_public_event(uuid,uuid,text,integer,text) from public,anon,authenticated;
grant execute on function public.record_public_event(uuid,uuid,text,integer,text) to service_role;

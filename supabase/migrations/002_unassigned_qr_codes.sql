-- Allow QR codes to be printed before they are linked to a branch.
alter table public.nfc_cards alter column shop_id drop not null;

-- A branch can have more than one active QR location/code.
drop index if exists public.one_active_card_per_shop;

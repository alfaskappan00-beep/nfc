-- Server routes use the Supabase service role to resolve stable QR tokens.
grant select on table public.qr_links to service_role;

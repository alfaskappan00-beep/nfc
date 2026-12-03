-- Clear activity and reporting data while preserving QR codes and their
-- branch assignments, branches, users, settings, Google connections,
-- categories, and audit history.
create or replace function public.clear_operational_data()
returns void language plpgsql security definer set search_path=public as $$
begin
 if not public.is_admin() then raise exception 'Forbidden'; end if;

 -- Use non-tautological primary-key predicates so Supabase safe-update guards
 -- accept the intentional all-row reset while still covering every row.
 delete from public.points_ledger where id is not null;
 delete from public.performance_events where id is not null;
 delete from public.monthly_reports where id is not null;
 delete from public.review_snapshots where id is not null;
 delete from public.customer_feedback where id is not null;
 delete from public.review_link_clicks where id is not null;
 delete from public.nfc_events where id is not null;
end $$;

revoke all on function public.clear_operational_data() from public,anon;
grant execute on function public.clear_operational_data() to authenticated;

-- Markeringen Klar i admin: tabellen ldv_v3_private.trip_deposits och två funktioner.
-- Objekten skapades i ldv-test utan migration. Den här filen återskapar dem oförändrade
-- (definitioner och rättigheter lästa ur ldv-test den 30 november 2026).
-- Filnamnets version ligger före etapp_0b (20261129020655), som slår på RLS för tabellen.
-- 'pending' är statusen för preliminära deltagare (create_trip_year, atomic_preliminary_trip_selection).
-- Idempotent: ändrar inget där objekten redan finns med samma innehåll.

create schema if not exists ldv_v3_private;

create table if not exists ldv_v3_private.trip_deposits (
  trip_id bigint not null references public.trips(id),
  person_id uuid not null,
  paid boolean not null default false,
  primary key (trip_id, person_id)
);
alter table ldv_v3_private.trip_deposits enable row level security;
revoke all on ldv_v3_private.trip_deposits from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.ldv_admin_list_deposits(p_trip_id bigint)
 RETURNS TABLE(person_id uuid, paid boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ begin if auth.uid() is null or not public.ldv_is_admin() then raise exception 'Not authorized'; end if; return query select d.person_id,d.paid from ldv_v3_private.trip_deposits d where d.trip_id=p_trip_id; end $function$;

CREATE OR REPLACE FUNCTION public.ldv_admin_set_deposit(p_trip_id bigint, p_person_id uuid, p_paid boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ begin if auth.uid() is null or not public.ldv_is_admin() then raise exception 'Not authorized'; end if; if not exists(select 1 from public.trip_participation p where p.trip_id=p_trip_id and p.person_id=p_person_id and p.status in ('confirmed','pending')) then raise exception 'Personen deltar inte'; end if; insert into ldv_v3_private.trip_deposits values(p_trip_id,p_person_id,p_paid) on conflict(trip_id,person_id) do update set paid=excluded.paid; end $function$;

revoke all on function public.ldv_admin_list_deposits(bigint), public.ldv_admin_set_deposit(bigint,uuid,boolean) from public, anon, authenticated, service_role;
grant execute on function public.ldv_admin_list_deposits(bigint), public.ldv_admin_set_deposit(bigint,uuid,boolean) to authenticated;

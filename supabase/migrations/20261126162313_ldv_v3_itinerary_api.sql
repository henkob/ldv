-- Kopierad oförändrad från supabase_migrations.schema_migrations i ldv-test den 29 november 2026.
-- Körd i ldv-test som version 20261126162313. Saknades tidigare i repot.
-- Funktionen har senare ersatts av independent_notices, unpublish_notice och separate_program_travel_publication.
create function ldv_v3_private.itinerary(p_trip bigint,p_action text,p_program jsonb default null,p_travel jsonb default null,p_revision bigint default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare a boolean; r bigint; result jsonb;
begin
if auth.uid() is null then raise exception 'Access denied' using errcode='42501'; end if;
a:=public.ldv_is_admin();
if p_action='read' then
 if not a and not (public.ldv_is_participant() and exists(select 1 from public.ldv_access_status() s where s.is_open and s.active_trip_id=p_trip)) then raise exception 'Access denied' using errcode='42501'; end if;
 return (select jsonb_build_object('program',p.published,'travel',t.published,'published_at',p.published_at) from public.trip_program p join public.trip_travel t using(trip_id) where p.trip_id=p_trip);
end if;
if not a then raise exception 'Access denied' using errcode='42501'; end if;
if p_action not in ('draft','save','publish') then raise exception 'Invalid action'; end if;
if p_action='draft' then return coalesce((select jsonb_build_object('program',p.draft,'travel',t.draft,'revision',p.revision) from public.trip_program p join public.trip_travel t using(trip_id) where p.trip_id=p_trip),jsonb_build_object('program','[]'::jsonb,'travel','{}'::jsonb,'revision',0)); end if;
insert into public.trip_program(trip_id) values(p_trip) on conflict do nothing;
insert into public.trip_travel(trip_id) values(p_trip) on conflict do nothing;
select revision into r from public.trip_program where trip_id=p_trip for update;
if p_revision is distinct from r then raise exception 'Revision conflict'; end if;
if p_action='save' then
 if jsonb_typeof(p_program) is distinct from 'array' or jsonb_typeof(p_travel) is distinct from 'object' or octet_length(p_program::text)+octet_length(p_travel::text)>500000 then raise exception 'Invalid content'; end if;
 update public.trip_program set draft=p_program,revision=r+1 where trip_id=p_trip;
 update public.trip_travel set draft=p_travel,revision=r+1 where trip_id=p_trip;
else
 update public.trip_program set published=draft,published_at=now(),revision=r+1 where trip_id=p_trip;
 update public.trip_travel set published=draft,published_at=now(),revision=r+1 where trip_id=p_trip;
end if;
return jsonb_build_object('revision',r+1);
end $$;
revoke all on function ldv_v3_private.itinerary(bigint,text,jsonb,jsonb,bigint) from public,anon,authenticated;
grant execute on function ldv_v3_private.itinerary(bigint,text,jsonb,jsonb,bigint) to authenticated;
create function public.ldv_v3_itinerary(p_trip bigint,p_action text,p_program jsonb default null,p_travel jsonb default null,p_revision bigint default null) returns jsonb language sql security invoker set search_path='' as $$ select ldv_v3_private.itinerary(p_trip,p_action,p_program,p_travel,p_revision) $$;
revoke all on function public.ldv_v3_itinerary(bigint,text,jsonb,jsonb,bigint) from public,anon,authenticated;
grant execute on function public.ldv_v3_itinerary(bigint,text,jsonb,jsonb,bigint) to authenticated;

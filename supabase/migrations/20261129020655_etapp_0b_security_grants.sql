-- Produktionens version av etapp 0b. Kontrollen godtar resans namn i produktion, "Sankt Anton",
-- och i testmiljön, "St. Anton". Övriga satser är oförändrade från versionen som kördes i testmiljön.
-- LDV etapp 0b – säkerhetsåtgärder, godkänd 2026-11-29 (A1–A3, B, C).
do $$
begin
  if not exists (select 1 from public.trips where year = 2027 and destination in ('St. Anton','Sankt Anton') and is_current) then
    raise exception 'Fel databas eller oväntat utgångsläge – avbryter';
  end if;
  if (select count(*) from pg_policies where schemaname = 'public' and tablename = 'ldv_admin_notes') <> 4 then
    raise exception 'ldv_admin_notes har inte de förväntade 4 policyerna – avbryter';
  end if;
end $$;

-- A1
revoke truncate, references, trigger, maintain on table public.trips from anon, authenticated;
-- A2 (SELECT/INSERT/UPDATE/DELETE behålls för admin-policyerna)
revoke truncate, references, trigger, maintain on table public.ldv_admin_notes from authenticated;
-- A3
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
-- B
alter default privileges for role postgres in schema public
  revoke truncate, references, trigger, maintain on tables from anon, authenticated;
-- C
alter table ldv_v3_private.trip_deposits enable row level security;
